/**
 * TrainingService - Session management and move processing for line drilling
 */

import { Chess } from 'chess.js';
import {
  TrainingConfig,
  TrainingSession,
  Line,
  LineStats,
  DrillResult,
} from '@types';
import { Repertoire, normalizeFen } from '@types';
import { LineExtractor } from './LineExtractor';
import { SM2Service } from '@services/srs/SM2Service';

const ACTIVE_BATCH_SIZE = 100;
/**
 * Where a never-drilled line sits on the recommendation scale (a mistake rate in [0,1]).
 * Above a line you get right two thirds of the time, below one you actively keep failing.
 */
const UNSEEN_LINE_SCORE = 0.5;

const FAILED = 0;
const HARD = 3;
export const GOOD = 4;

/** SM-2 quality for a finished line. One slip still passes: it may only be a misdrag. */
const gradeFor = (mistakes: number): number =>
  mistakes === 0 ? GOOD : mistakes === 1 ? HARD : FAILED;

export const TrainingService = {
  /**
   * Start a new training session from config
   */
  startSession(
    config: TrainingConfig,
    repertoire: Repertoire,
    allLineStats: LineStats[]
  ): TrainingSession {
    // Extract lines from all chapters (or specific chapters if specified)
    const chapters = config.chapterIds?.length
      ? repertoire.chapters.filter(ch => config.chapterIds!.includes(ch.id))
      : repertoire.chapters;

    let allLines: Line[] = [];
    for (const chapter of chapters) {
      const lines = LineExtractor.fromChapter(
        chapter,
        repertoire.id,
        repertoire.color,
        config.maxDepth,
        config.opponentBranchingOnly
      );
      allLines = allLines.concat(lines);
    }

    // Filter to only lines with user moves
    allLines = LineExtractor.filterLinesWithUserMoves(allLines);

    // Narrow the pool to the requested selection
    if (config.selection.kind === 'due') {
      const now = new Date();
      const dueLineIds = new Set(
        allLineStats
          .filter(stat => new Date(stat.nextReviewDate) <= now)
          .map(stat => stat.lineId)
      );
      allLines = allLines.filter(line => dueLineIds.has(line.id));
    }

    if (config.selection.kind === 'new') {
      const drilled = new Set(allLineStats.filter(stat => stat.totalDrills > 0).map(stat => stat.lineId));
      allLines = allLines.filter(line => !drilled.has(line.id));
    }

    if (config.selection.kind === 'from-position') {
      const target = normalizeFen(config.selection.fen);
      allLines = allLines
        .map(line => this.trimLineToPosition(line, target))
        .filter((line): line is Line => line !== null);
      // Trimming can leave a tail with nothing for the user to play
      allLines = LineExtractor.filterLinesWithUserMoves(allLines);
    }

    // Order the whole pool before the batch split: the batch is the head of the pool, so
    // ordering only the batch would drill the first hundred lines of a big repertoire and
    // never reach the rest. Shuffle for random; for width-first interleave the branches,
    // since extraction order puts every deep continuation of the first reply at the head.
    if (config.order === 'random') {
      allLines = this.shuffle(allLines);
    } else if (config.order === 'width-first') {
      allLines = LineExtractor.orderForWidthFirst(allLines);
    }

    // The sort is stable, so lines the score cannot separate (a repertoire not yet drilled
    // ties them all) keep the order above instead of falling back to extraction order.
    if (config.selection.kind === 'recommended') {
      allLines = this.sortByRecommendation(allLines, allLineStats);
    }

    // Split into active batch and holdback when over the limit
    let activeLines = allLines.slice(0, ACTIVE_BATCH_SIZE);
    const holdbackLines = allLines.slice(ACTIVE_BATCH_SIZE);
    // Under 'recommended' the batch is the highest-priority lines; random reorders within it
    if (config.order === 'random' && config.selection.kind === 'recommended') {
      activeLines = this.shuffle(activeLines);
    }

    return {
      id: this.generateSessionId(),
      repertoireId: repertoire.id,
      chapterIds: config.chapterIds ?? [],
      color: repertoire.color,
      order: config.order,
      guidance: config.guidance,
      presentation: config.presentation,
      maxDepth: config.maxDepth ?? null,
      lines: activeLines,
      holdbackLines,
      totalLineCount: allLines.length,
      currentLineIndex: 0,
      currentMoveIndex: 0,
      currentDepth: 0,
      lineProgress: {},
      linesCompleted: 0,
      completedLineIds: [],
      lineMistakes: {},
      startedAt: new Date(),
      isComplete: false,
      awaitingRating: false,
    };
  },

  /**
   * The branches this line did not take, one user move each.
   *
   * Depth-first commits to one continuation and does not come back to the position it
   * branched from until much later, so "what does my repertoire say against their other
   * replies?" is a question the drill cannot answer at the moment it occurs to you. These
   * are those replies: every other move from the position this line branched at, followed
   * by the answer prepared for it, and nothing deeper — it is a detour, not a session.
   *
   * Alternatives are searched across all the session's chapters, not just the current
   * one, because a repertoire usually files the opponent's other replies as separate
   * chapters: drilling the Sicilian and asking what meets 1...e5 is exactly the case.
   */
  alternativesAtCurrentPosition(session: TrainingSession, repertoire: Repertoire): Line[] {
    const line = session.lines[session.currentLineIndex];
    if (!line) return [];
    const current = line.moves.filter(m => m.isUserMove)[session.currentMoveIndex];
    if (!current) return [];

    const index = line.moves.findIndex(m => m.nodeId === current.nodeId);
    const previous = index > 0 ? line.moves[index - 1] : null;
    // Nothing led into this position within the line, so nothing branched away from it.
    if (!previous) return [];

    const anchor = normalizeFen(previous.preFen);
    const chapters = session.chapterIds.length
      ? repertoire.chapters.filter(ch => session.chapterIds.includes(ch.id))
      : repertoire.chapters;

    const seen = new Set<string>();
    const alternatives: Line[] = [];
    for (const chapter of chapters) {
      const lines = LineExtractor.fromChapter(
        chapter, repertoire.id, repertoire.color, session.maxDepth ?? undefined
      );
      for (const candidate of lines) {
        const tail = this.trimLineToPosition(candidate, anchor);
        if (!tail || tail.moves.length === 0) continue;
        // The reply you are already being drilled on is not an alternative to itself.
        if (tail.moves[0].san === previous.san) continue;
        const answer = tail.moves.findIndex(m => m.isUserMove);
        if (answer === -1) continue;

        const moves = tail.moves.slice(0, answer + 1);
        // Lines sharing a reply differ only past the answer, which this cut discards.
        const key = moves.map(m => m.san).join(' ');
        if (seen.has(key)) continue;
        seen.add(key);
        // A synthetic id: these are two-move fragments, and crediting a whole line's SM-2
        // schedule for one of them would push out a line that was never drilled.
        alternatives.push({ ...tail, id: `alt:${key}`, moves, depth: moves.length });
      }
    }
    return alternatives;
  },

  /** A detour session over those alternatives, or null when the line branches nowhere. */
  startAlternativesSession(
    session: TrainingSession,
    repertoire: Repertoire
  ): TrainingSession | null {
    const lines = this.alternativesAtCurrentPosition(session, repertoire);
    if (lines.length === 0) return null;

    return {
      ...session,
      id: this.generateSessionId(),
      // Width-first is what "all of them, one move each" means once the lines are cut.
      order: 'width-first',
      lines,
      holdbackLines: [],
      totalLineCount: lines.length,
      currentLineIndex: 0,
      currentMoveIndex: 0,
      currentDepth: 0,
      lineProgress: {},
      linesCompleted: 0,
      completedLineIds: [],
      lineMistakes: {},
      startedAt: new Date(),
      isComplete: false,
      awaitingRating: false,
    };
  },

  /**
   * Process a user move during training
   */
  processUserMove(session: TrainingSession, from: string, to: string, promotion?: string): DrillResult {
    const currentLine = session.lines[session.currentLineIndex];
    if (!currentLine) {
      return {
        isCorrect: false,
        expectedMove: '',
        userMove: '',
        feedback: 'session-complete',
      };
    }

    // Get user positions in the current line
    const userMoves = currentLine.moves.filter(m => m.isUserMove);
    const currentUserMove = userMoves[session.currentMoveIndex];

    if (!currentUserMove) {
      return {
        isCorrect: false,
        expectedMove: '',
        userMove: '',
        feedback: 'line-complete',
      };
    }

    // Validate the move
    const chess = new Chess(currentUserMove.preFen);
    let move;
    try {
      move = chess.move({ from, to, promotion });
      if (!move) {
        return {
          isCorrect: false,
          expectedMove: currentUserMove.san,
          userMove: `${from}${to}`,
          feedback: 'incorrect',
        };
      }
    } catch {
      return {
        isCorrect: false,
        expectedMove: currentUserMove.san,
        userMove: `${from}${to}`,
        feedback: 'incorrect',
      };
    }

    // Check if move matches expected move
    const isCorrect = move.san === currentUserMove.san;

    if (!isCorrect) {
      // A move the repertoire also gives here, in this chapter or another line, is not a mistake
      const isAlternative = currentUserMove.alternatives?.includes(move.san) || session.lines.some(line => {
        if (line.id === currentLine.id) return false;
        return line.moves.some(m => m.isUserMove && m.preFen === currentUserMove.preFen && m.san === move.san);
      });
      if (!isAlternative) {
        // Per line: width-first switches lines between moves. Absent in older snapshots.
        session.lineMistakes ??= {};
        session.lineMistakes[currentLine.id] = (session.lineMistakes[currentLine.id] ?? 0) + 1;
      }
      return {
        isCorrect: false,
        expectedMove: currentUserMove.san,
        userMove: move.san,
        feedback: isAlternative ? 'alternative' : 'incorrect',
      };
    }

    // Move is correct - check what comes next
    const currentMoveIndexInLine = currentLine.moves.findIndex(
      m => m.nodeId === currentUserMove.nodeId
    );

    const nextMoveInLine = currentLine.moves[currentMoveIndexInLine + 1];

    if (!nextMoveInLine) {
      // Line is complete
      return {
        isCorrect: true,
        expectedMove: currentUserMove.san,
        userMove: move.san,
        feedback: 'line-complete',
        resultFen: currentUserMove.fen,
      };
    }

    if (nextMoveInLine.isUserMove) {
      // Next move is also user's turn (shouldn't happen in normal chess, but handle it)
      return {
        isCorrect: true,
        expectedMove: currentUserMove.san,
        userMove: move.san,
        feedback: 'correct',
        resultFen: currentUserMove.fen,
        nextPosition: {
          fen: nextMoveInLine.preFen,
          isUserTurn: true,
        },
      };
    } else {
      // Next move is opponent's - return it for auto-play
      return {
        isCorrect: true,
        expectedMove: currentUserMove.san,
        userMove: move.san,
        feedback: 'correct',
        resultFen: currentUserMove.fen,
        opponentMove: nextMoveInLine.san,
        opponentFen: nextMoveInLine.fen,
        nextPosition: this.getNextUserPosition(session, currentMoveIndexInLine + 2),
      };
    }
  },

  /**
   * Get the next user position after opponent moves
   */
  getNextUserPosition(
    session: TrainingSession,
    startIndex: number
  ): { fen: string; isUserTurn: boolean } | undefined {
    const currentLine = session.lines[session.currentLineIndex];
    if (!currentLine) return undefined;

    for (let i = startIndex; i < currentLine.moves.length; i++) {
      const move = currentLine.moves[i];
      if (move.isUserMove) {
        return {
          fen: move.preFen,
          isUserTurn: true,
        };
      }
    }

    return undefined;
  },

  /**
   * Advance to the next position in the session
   * Returns true if there's more to drill, false if line is complete
   */
  advanceToNextPosition(session: TrainingSession): boolean {
    // A finished line picked again is drilled straight through: width-first would hop away
    const line = session.lines[session.currentLineIndex];
    if (session.order === 'width-first' && !session.completedLineIds.includes(line.id)) {
      return this.advanceWidthFirst(session);
    } else {
      return this.advanceDepthFirst(session);
    }
  },

  /**
   * Advance for depth-first mode (complete one line before moving to next)
   */
  advanceDepthFirst(session: TrainingSession): boolean {
    const currentLine = session.lines[session.currentLineIndex];
    const userMoves = currentLine.moves.filter(m => m.isUserMove);

    // Move to next user move in current line
    if (session.currentMoveIndex < userMoves.length - 1) {
      session.currentMoveIndex++;
      return true;
    }

    // Current line complete - mark it for rating
    session.awaitingRating = true;
    return false;
  },

  /**
   * Advance for width-first mode (test all lines at depth N before depth N+1)
   */
  advanceWidthFirst(session: TrainingSession): boolean {
    // Initialize line progress if not done
    if (Object.keys(session.lineProgress).length === 0) {
      session.lines.forEach(line => {
        session.lineProgress[line.id] = 0;
      });
    }

    // Mark current position as complete
    const currentLine = session.lines[session.currentLineIndex];
    const currentDepth = session.currentMoveIndex;
    session.lineProgress[currentLine.id] = currentDepth + 1;

    // Auto-advance all other lines that share the identical move at this depth
    // (same pre-position + same SAN). No point re-testing shared prefix moves.
    const currentLineUserMoves = currentLine.moves.filter(m => m.isUserMove);
    const completedMove = currentLineUserMoves[currentDepth];
    if (completedMove) {
      for (const line of session.lines) {
        if (line.id === currentLine.id) continue;
        const progress = session.lineProgress[line.id] || 0;
        if (progress > currentDepth) continue;
        const lineUserMoves = line.moves.filter(m => m.isUserMove);
        const moveAtDepth = lineUserMoves[currentDepth];
        if (moveAtDepth && moveAtDepth.preFen === completedMove.preFen && moveAtDepth.san === completedMove.san) {
          session.lineProgress[line.id] = currentDepth + 1;
        }
      }
    }

    // Check if current line is now complete (all user moves tested)
    if (session.lineProgress[currentLine.id] >= currentLineUserMoves.length) {
      // Line complete - await rating
      session.awaitingRating = true;
      return false;
    }

    const next = this.nextWidthFirstLine(session);
    if (!next) {
      session.isComplete = true;
      return false;
    }

    session.currentLineIndex = next.index;
    session.currentMoveIndex = next.progress;
    session.currentDepth = next.progress;
    return true;
  },

  /**
   * The least-drilled line still unfinished, which is the whole of the width-first rule.
   *
   * Written as "least progress wins" rather than "scan forward for a line at the depth we
   * are on": rating a line moves the cursor to wherever the next unfinished line sits, so
   * the depth the cursor is on and a line's own progress are not the same number. Scanning
   * forward from the cursor also passed over earlier lines still owing a move at this
   * depth, and the next pass then asked them one move deeper — skipping the move they were
   * owed and never coming back to it.
   *
   * Ties scan from just past the current line, so equally-drilled lines take turns instead
   * of the list order deciding everything.
   */
  nextWidthFirstLine(session: TrainingSession): { index: number; progress: number } | null {
    const count = session.lines.length;
    let best: { index: number; progress: number } | null = null;

    for (let step = 1; step <= count; step++) {
      const index = (session.currentLineIndex + step) % count;
      const line = session.lines[index];
      const total = line.moves.filter(m => m.isUserMove).length;
      if (total === 0) continue;
      const progress = session.lineProgress[line.id] || 0;
      if (progress >= total) continue;
      if (!best || progress < best.progress) best = { index, progress };
    }

    return best;
  },

  /**
   * Complete current line, graded by the mistakes made on it, and advance to next line
   * Returns updated LineStats and whether session continues
   */
  completeLineAndAdvance(
    session: TrainingSession,
    existingStats: LineStats[]
  ): { updatedStats: LineStats; alsoCompleted: LineStats[]; hasMore: boolean } {
    const currentLine = session.lines[session.currentLineIndex];
    // Drilled again after it was finished: passing twice in one sitting is no new evidence
    // for the schedule, but failing is
    const recorded = existingStats.find(s => s.lineId === currentLine.id);
    const passedAgain = session.completedLineIds.includes(currentLine.id) && !this.isCurrentLineFailed(session);
    const updatedStats = passedAgain && recorded
      ? recorded
      : this.gradeLine(session, currentLine, existingStats);
    this.takeMistakes(session, currentLine.id);

    // Record the line as fully drilled. Progress is normally written by advanceWidthFirst,
    // but the *last* move of a line never reaches it: processUserMove answers that move
    // with 'line-complete' instead of advancing. The width-first searches below go by
    // progress alone, so without this the line still looks unfinished and its final move
    // is asked again — for a one-move line, immediately and forever.
    session.lineProgress[currentLine.id] = currentLine.moves.filter(m => m.isUserMove).length;

    if (!session.completedLineIds.includes(currentLine.id)) {
      session.completedLineIds.push(currentLine.id);
    }
    session.linesCompleted = session.completedLineIds.length;
    session.awaitingRating = false;

    // Width-first shares prefixes, so drilling a long line carries every shorter line that
    // is a prefix of it all the way to complete — without that line ever being current, and
    // so without anything ever asking for a rating. Those lines *were* answered, every move
    // of them, so they are credited here. Before this they were silently dropped: no SM2
    // update at all, and linesCompleted undercounting what the user actually drilled.
    const alsoCompleted: LineStats[] = [];
    if (session.order === 'width-first') {
      for (const line of session.lines) {
        if (session.completedLineIds.includes(line.id)) continue;
        const userMoves = line.moves.filter(m => m.isUserMove);
        if (userMoves.length === 0) continue;
        if ((session.lineProgress[line.id] ?? 0) < userMoves.length) continue;
        alsoCompleted.push(this.gradeLine(session, line, existingStats));
        session.completedLineIds.push(line.id);
      }
      session.linesCompleted = session.completedLineIds.length;
    }

    if (session.order !== 'width-first') {
      // Depth-first and random both walk the pool sequentially; random just shuffled it
      const next = this.nextUndrilledLine(session);
      if (next !== null) {
        session.currentLineIndex = next;
        session.currentMoveIndex = 0;
        return { updatedStats, alsoCompleted, hasMore: true };
      } else if (session.holdbackLines.length > 0) {
        // Promote next batch from holdback
        this.promoteFromHoldback(session);
        return { updatedStats, alsoCompleted, hasMore: true };
      } else {
        session.isComplete = true;
        return { updatedStats, alsoCompleted, hasMore: false };
      }
    } else {
      // Width-first: resume on the least-drilled line still unfinished
      const next = this.nextWidthFirstLine(session);
      if (next) {
        session.currentLineIndex = next.index;
        session.currentMoveIndex = next.progress;
        session.currentDepth = next.progress;
        return { updatedStats, alsoCompleted, hasMore: true };
      }

      // All active lines complete — check holdback
      if (session.holdbackLines.length > 0) {
        this.promoteFromHoldback(session);
        return { updatedStats, alsoCompleted, hasMore: true };
      }

      session.isComplete = true;
      return { updatedStats, alsoCompleted, hasMore: false };
    }
  },

  /** The next line not drilled yet, wrapping round: lines can be picked out of order from the list. */
  nextUndrilledLine(session: TrainingSession): number | null {
    const count = session.lines.length;
    for (let step = 1; step < count; step++) {
      const index = (session.currentLineIndex + step) % count;
      if (!session.completedLineIds.includes(session.lines[index].id)) return index;
    }
    return null;
  },

  /** Move to a line picked from the list. A finished one starts over: it has no move left to ask. */
  selectLine(session: TrainingSession, lineIndex: number): void {
    const line = session.lines[lineIndex];
    const progress = session.lineProgress[line.id] ?? 0;
    const total = line.moves.filter(m => m.isUserMove).length;
    session.currentLineIndex = lineIndex;
    session.currentMoveIndex = progress < total ? progress : 0;
    session.currentDepth = session.currentMoveIndex;
  },

  isCurrentLineFailed(session: TrainingSession): boolean {
    const line = session.lines[session.currentLineIndex];
    return !!line && gradeFor(session.lineMistakes?.[line.id] ?? 0) === FAILED;
  },

  gradeLine(session: TrainingSession, line: Line, existingStats: LineStats[]): LineStats {
    const mistakes = this.takeMistakes(session, line.id);
    return this.applyRating(line, gradeFor(mistakes), existingStats, mistakes);
  },

  takeMistakes(session: TrainingSession, lineId: string): number {
    const mistakes = session.lineMistakes?.[lineId] ?? 0;
    if (session.lineMistakes) delete session.lineMistakes[lineId];
    return mistakes;
  },

  /** Put the current line back at its first move. */
  restartLine(session: TrainingSession): void {
    const line = session.lines[session.currentLineIndex];
    session.lineProgress[line.id] = 0;
    session.currentMoveIndex = 0;
    session.currentDepth = 0;
    session.awaitingRating = false;
  },

  /** Records a failed drill of the current line and stays on it. */
  failLineAndRestart(session: TrainingSession, existingStats: LineStats[]): LineStats {
    const line = session.lines[session.currentLineIndex];
    const updated = this.applyRating(line, FAILED, existingStats, this.takeMistakes(session, line.id));
    this.restartLine(session);
    return updated;
  },

  /** Apply SM-2 to one line, creating its stats row if this is its first drill. */
  applyRating(
    line: Line,
    quality: number,
    existingStats: LineStats[],
    mistakes: number
  ): LineStats {
    const lineStats: LineStats = existingStats.find(s => s.lineId === line.id) ?? {
      lineId: line.id,
      repertoireId: line.repertoireId,
      chapterId: line.chapterId,
      easeFactor: 2.5,
      interval: 0,
      repetitions: 0,
      nextReviewDate: new Date(),
      totalDrills: 0,
      correctCount: 0,
      mistakeCount: 0,
    };

    const sm2Result = SM2Service.calculateNext(lineStats, quality);
    return {
      ...lineStats,
      easeFactor: sm2Result.easeFactor,
      interval: sm2Result.interval,
      repetitions: sm2Result.repetitions,
      nextReviewDate: sm2Result.nextReviewDate,
      lastReviewDate: new Date(),
      totalDrills: lineStats.totalDrills + 1,
      correctCount: lineStats.correctCount + (mistakes === 0 ? 1 : 0),
      mistakeCount: lineStats.mistakeCount + mistakes,
    };
  },

  /**
   * Get the current position to display
   */
  getCurrentPosition(session: TrainingSession): { fen: string; expectedMove: string } | null {
    const currentLine = session.lines[session.currentLineIndex];
    if (!currentLine) return null;

    const userMoves = currentLine.moves.filter(m => m.isUserMove);
    const currentUserMove = userMoves[session.currentMoveIndex];

    if (!currentUserMove) return null;

    return {
      fen: currentUserMove.preFen,
      expectedMove: currentUserMove.san,
    };
  },

  /**
   * Replace completed active lines with the next batch from holdback.
   * Removes all completed lines, appends up to ACTIVE_BATCH_SIZE new ones.
   */
  /**
   * Bring the next batch out of holdback without waiting for the active lines to finish.
   * Lines are appended, so every index — including the cursor's — stays valid.
   */
  loadMoreFromHoldback(session: TrainingSession): number {
    const more = session.holdbackLines.splice(0, ACTIVE_BATCH_SIZE);
    session.lines = [...session.lines, ...more];
    return more.length;
  },

  promoteFromHoldback(session: TrainingSession): void {
    // Remove completed lines from active set
    const incompleteLines = session.lines.filter(line => {
      const userMoves = line.moves.filter(m => m.isUserMove);
      const progress = session.lineProgress[line.id] || 0;
      return progress < userMoves.length;
    });

    // How many slots are free
    const slotsAvailable = ACTIVE_BATCH_SIZE - incompleteLines.length;
    const promoted = session.holdbackLines.splice(0, slotsAvailable);

    session.lines = [...incompleteLines, ...promoted];
    session.currentLineIndex = 0;
    session.currentMoveIndex = 0;

    // Width-first can carry part-drilled lines across a promotion, and move 0 of one of
    // those has already been answered. Place the cursor by progress, as everywhere else.
    if (session.order === 'width-first') {
      const next = this.nextWidthFirstLine(session);
      if (next) {
        session.currentLineIndex = next.index;
        session.currentMoveIndex = next.progress;
        session.currentDepth = next.progress;
      }
    }
  },

  /**
   * Get progress info for display
   */
  getProgress(session: TrainingSession): {
    lineNumber: number;
    totalLines: number;
    moveNumber: number;
    totalMovesInLine: number;
    linesCompleted: number;
    holdbackCount: number;
  } {
    const currentLine = session.lines[session.currentLineIndex];
    const userMoves = currentLine?.moves.filter(m => m.isUserMove) ?? [];

    return {
      lineNumber: session.linesCompleted + 1,
      totalLines: session.totalLineCount,
      moveNumber: session.currentMoveIndex + 1,
      totalMovesInLine: userMoves.length,
      linesCompleted: session.linesCompleted,
      holdbackCount: session.holdbackLines.length,
    };
  },

  /**
   * Generate unique session ID
   */
  /**
   * Cut a line down to the part that starts at `normalizedTargetFen`.
   *
   * Drilling "from here" should begin at the position, not replay the line from move one.
   * Returns null when the line never reaches the position. The line keeps its id, so the
   * scheduler still treats this as evidence about the same line.
   */
  trimLineToPosition(line: Line, normalizedTargetFen: string): Line | null {
    const index = line.moves.findIndex(m => normalizeFen(m.preFen) === normalizedTargetFen);
    if (index === -1) return null;
    if (index === 0) return line;

    const moves = line.moves.slice(index);
    return { ...line, moves, depth: moves.length };
  },

  /**
   * How badly a line needs drilling. Higher comes first.
   *
   * A line you keep getting wrong outranks everything. A line you have never seen sits
   * above lines you mostly get right, so "recommended" still feeds you new material
   * instead of only ever re-showing old wounds.
   */
  recommendationScore(stats: LineStats | undefined): number {
    if (!stats || stats.totalDrills === 0) return UNSEEN_LINE_SCORE;
    return stats.mistakeCount / stats.totalDrills;
  },

  /** Weakest first, then how overdue, so equally-shaky lines surface oldest-first. */
  sortByRecommendation(lines: Line[], allLineStats: LineStats[]): Line[] {
    const statsById = new Map(allLineStats.map(s => [s.lineId, s]));
    const now = Date.now();

    return [...lines].sort((a, b) => {
      const statsA = statsById.get(a.id);
      const statsB = statsById.get(b.id);

      const scoreDiff = this.recommendationScore(statsB) - this.recommendationScore(statsA);
      if (scoreDiff !== 0) return scoreDiff;

      const overdueA = statsA ? now - new Date(statsA.nextReviewDate).getTime() : 0;
      const overdueB = statsB ? now - new Date(statsB.nextReviewDate).getTime() : 0;
      return overdueB - overdueA;
    });
  },

  /**
   * The stats that belong to these lines. A chapter also has rows for lines the current
   * filters do not produce (a depth limit changes line ids), which must not be counted.
   */
  statsForLines(lines: Line[], allLineStats: LineStats[]): LineStats[] {
    const ids = new Set(lines.map(line => line.id));
    return allLineStats.filter(stat => ids.has(stat.lineId));
  },

  /** Fisher-Yates, on a copy. */
  shuffle<T>(items: T[]): T[] {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  },

  generateSessionId(): string {
    return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  },
};

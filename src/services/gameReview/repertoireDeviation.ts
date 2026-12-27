/**
 * Where a game left the repertoire, from positions alone - no engine.
 *
 * Every lookup is by normalized FEN, never by ply or move sequence, so any move order that
 * reaches a prepared position counts. The whole game is walked: an opponent's surprise
 * followed by a transposition back leaves the later moves still checkable, and a different
 * move of your own is only a miss if the game never gets back to a prepared position.
 */

import { Chess } from 'chess.js';
import { Line, Repertoire, RepertoireColor, normalizeFen } from '@types';
import { LineExtractor } from '@services/training/LineExtractor';

export interface PreparedPosition {
  fen: string;
  /** The repertoire's moves here. Empty where a line ends. */
  moves: Set<string>;
  /** Also accepted: alternatives the repertoire gives but does not drill. */
  accepted: Set<string>;
  /** Lines passing through this position, main lines first. */
  lines: Line[];
}

export type RepertoireIndex = Map<string, PreparedPosition>;

export type GameOutcome =
  /** The player had a prepared move and played something else. */
  | { kind: 'missed'; fen: string; ply: number; played: string; expected: string[]; lines: Line[] }
  /** The opponent played a move with no prepared answer. */
  | { kind: 'gap'; fen: string; ply: number; played: string }
  /** The game outlasted the preparation. */
  | { kind: 'prep-ended'; fen: string; ply: number }
  /** The game stayed prepared to its last move. */
  | { kind: 'followed' }
  /** This repertoire never applied. */
  | { kind: 'not-covered' };

export interface GameCheck {
  outcome: GameOutcome;
  /** Moves of the player's own that kept the game in their repertoire. */
  bookMoves: number;
  /** The prepared moves the player found, in game order. */
  recalled: RecalledMove[];
}

export interface RecalledMove {
  fen: string;
  ply: number;
  san: string;
}

export function buildRepertoireIndex(
  repertoires: Repertoire[],
  color: RepertoireColor
): RepertoireIndex {
  const index: RepertoireIndex = new Map();
  const at = (fen: string) => {
    const key = normalizeFen(fen);
    let position = index.get(key);
    if (!position) {
      position = { fen: key, moves: new Set(), accepted: new Set(), lines: [] };
      index.set(key, position);
    }
    return position;
  };

  for (const repertoire of repertoires.filter(r => r.color === color)) {
    for (const chapter of repertoire.chapters) {
      for (const line of LineExtractor.fromChapter(chapter, repertoire.id, color)) {
        for (const move of line.moves) {
          const position = at(move.preFen);
          position.moves.add(move.san);
          move.alternatives?.forEach(san => position.accepted.add(san));
          if (!position.lines.includes(line)) position.lines.push(line);
          at(move.fen);
        }
      }
    }
  }

  for (const position of index.values()) {
    position.lines.sort((a, b) => Number(b.isMainLine) - Number(a.isMainLine));
  }
  return index;
}

export function checkGame(
  moves: string[],
  color: RepertoireColor,
  index: RepertoireIndex,
  startFen?: string
): GameCheck {
  const chess = new Chess(startFen);
  // The latest move played from a prepared position into an unprepared one
  let exit: GameOutcome | null = null;
  // A move that left the repertoire, forgiven if the game finds its way back
  let pending: GameOutcome | null = null;
  let bookMoves = 0;
  const recalled: RecalledMove[] = [];
  let inBook = index.has(normalizeFen(chess.fen()));

  for (let ply = 0; ply < moves.length; ply++) {
    const fen = normalizeFen(chess.fen());
    const usersTurn = chess.turn() === color[0];
    const position = index.get(fen);

    let san: string;
    try {
      san = chess.move(moves[ply]).san;
    } catch {
      break;
    }
    const after = index.has(normalizeFen(chess.fen()));
    if (after) pending = null;

    if (position && position.moves.size > 0) {
      const prepared = position.moves.has(san) || position.accepted.has(san);
      if (usersTurn && (prepared || after)) bookMoves++;
      if (usersTurn && prepared) recalled.push({ fen, ply, san });
      if (usersTurn && !prepared && !after) {
        // Another first move is a choice of opening, not a forgotten one
        pending = ply === 0 ? { kind: 'not-covered' } : {
          kind: 'missed',
          fen,
          ply,
          played: san,
          expected: [...position.moves],
          lines: position.lines,
        };
      }
      if (!usersTurn && !after) exit = { kind: 'gap', fen, ply, played: san };
    } else if (position && !after) {
      exit = { kind: 'prep-ended', fen, ply };
    }
    inBook = after;
  }

  let outcome: GameOutcome = { kind: 'not-covered' };
  if (pending) outcome = pending;
  else if (inBook && bookMoves > 0) outcome = { kind: 'followed' };
  else if (exit && (bookMoves > 0 || exit.kind === 'gap')) outcome = exit;
  return { outcome, bookMoves, recalled };
}

/** Lines whose every move of the player's was found in the game. */
export function finishedLines(recalled: RecalledMove[], index: RepertoireIndex): Line[] {
  const found = new Set(recalled.map(move => `${move.fen} ${move.san}`));
  const lines = new Set(recalled.flatMap(move => index.get(move.fen)?.lines ?? []));
  return [...lines].filter(line => {
    const own = line.moves.filter(move => move.isUserMove);
    return own.length > 0 && own.every(move => found.has(`${normalizeFen(move.preFen)} ${move.san}`));
  });
}

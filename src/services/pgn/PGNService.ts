/**
 * PGN Service - Parse PGN files and convert to internal types
 */

import { parse } from '@mliebelt/pgn-parser';
import { Chess } from 'chess.js';
import { UserGame } from '@types';
import { MoveTree, MoveNode, mergeArrows, mergeHighlights } from '@utils/MoveTree';
import { CAL_COLORS } from '@/types/annotation.types';
import { commentAround, joinComments } from './comments';

export interface ParsedGame {
  headers: Record<string, string>;
  moves: any[];
  gameComment?: string;
  /** Set when an illegal move cut the main line short while building the tree. */
  truncated?: boolean;
  /** How to name this game to the user: its place in the file and its players or event. */
  label?: string;
}

/** Whether a drill line may run through a move; the first move of a variation is an alternative. */
export type Drills = (node: MoveNode, startsVariation: boolean) => boolean;

export interface MergeOptions {
  /** Where the game starts in the tree; the root when absent. */
  anchor?: MoveNode | null;
  drills?: Drills;
  onNode?: (node: MoveNode) => void;
}

export interface ParsedPgn {
  games: ParsedGame[];
  /** Labels of the games that could not be read. */
  skipped: string[];
}

const NULL_MOVES = new Set(['--', 'Z0']);

/** The parser rejects a whole game over any one of these publisher habits. */
function normalizeMovetext(pgn: string): string {
  return pgn
    .split('\n')
    .filter(line => !line.startsWith('%'))
    .map(line => /^\s*\[\s*\w+\s+"/.test(line)
      ? line.replace(/\\([[\]])/g, '$1')
      : line
        .replace(/\b0-0(-0)?(?![-\d])/g, (_, long) => (long ? 'O-O-O' : 'O-O'))
        .replace(/(O-O(?:-O)?)N\b/g, '$1')
        .replace(/(\$\d+)(?:N\b|[+=-]+)/g, '$1'))
    .join('\n');
}

/** Read from the text, since a game that cannot be parsed has no headers. */
function labelOf(gameText: string, number: number): string {
  const tag = (key: string): string => {
    const value = gameText.match(new RegExp(`^\\s*\\[\\s*${key}\\s+"([^"]*)"`, 'm'))?.[1].trim() ?? '';
    return /^[?*]?$/.test(value) ? '' : value;
  };
  const name = [tag('White'), tag('Black')].filter(Boolean).join(' - ') || tag('ChapterName') || tag('Event');
  return name ? `Game ${number}: ${name}` : `Game ${number}`;
}

function hasUsableStart(game: ParsedGame): boolean {
  if (!game.headers.FEN) return true;
  try {
    new Chess(game.headers.FEN);
    return true;
  } catch {
    return false;
  }
}

/**
 * Check if position i in str starts a PGN header line: [Key "Value"]
 */
function isHeaderLine(str: string, i: number): boolean {
  if (str[i] !== '[') return false;
  // Must match [Word "..."] pattern on the same line
  const lineEnd = str.indexOf('\n', i);
  const line = str.slice(i, lineEnd === -1 ? str.length : lineEnd).trim();
  return /^\[\s*\w+\s+"[^"]*"\s*\]$/.test(line);
}

export class PGNService {
  /**
   * Sanitize annotation tokens some PGN exports embed (@@ markers, bracketed text).
   * - Strips @@...@@ markers
   * - Converts [text] in move sections to {text} comments
   * - Flattens nested {} so the parser sees one comment per block
   */
  static sanitizePgn(pgn: string): string {
    // 1. Strip @@...@@ markers globally
    const result = pgn.replace(/@@[^@]*@@/g, '');

    // 2. Split into header section and move section(s).
    // PGN files can contain multiple games, each with headers then moves.
    // Headers are lines matching [Key "Value"], separated from moves by blank lines.
    // We process character-by-character to correctly handle all cases.
    let output = '';
    let inHeader = true;  // Start assuming headers
    let inComment = false;
    let i = 0;

    while (i < result.length) {
      const ch = result[i];

      // Detect transition from headers to moves: a blank line after header lines
      if (inHeader) {
        // Check if current line is a header line
        if (ch === '[' && isHeaderLine(result, i)) {
          // Copy the entire header line as-is
          const lineEnd = result.indexOf('\n', i);
          const end = lineEnd === -1 ? result.length : lineEnd + 1;
          output += result.slice(i, end);
          i = end;
          continue;
        }
        // Blank line or non-header content means we've entered the move section
        if (ch === '\n' || ch === '\r') {
          output += ch;
          i++;
          continue;
        }
        // Non-header, non-blank: we're now in the move section
        inHeader = false;
      }

      // Move section processing
      if (ch === '{') {
        inComment = true;
        output += ch;
      } else if (ch === '}') {
        inComment = false;
        output += ch;
      } else if (!inComment && ch === '[') {
        // Check if this starts a new game's header block
        if (isHeaderLine(result, i)) {
          inHeader = true;
          inComment = false;
          continue; // Re-process in header mode
        }
        // Bracketed text — convert to comment
        output += '{';
      } else if (!inComment && ch === ']') {
        output += '}';
      } else {
        output += ch;
      }
      i++;
    }

    // 3. Flatten nested {} — merge inner braces into the outer comment
    let prev = '';
    while (prev !== output) {
      prev = output;
      output = output.replace(
        /\{([^{}]*)\{([^{}]*)\}([^{}]*)\}/g,
        '{$1$2$3}'
      );
    }

    // 4. The parser gives up on a comment between a number and its move, and on an arrow
    // command cut off by the end of its comment
    return output
      .replace(/(\d+\.+)\s*((?:\{[^{}]*\}\s*)+)/g, '$2$1 ')
      .replace(/\[%\w+\s*(?=\})/g, '');
  }

  /**
   * Parse PGN string into array of games.
   * Resilient: parses each game individually, skipping unparseable ones.
   */
  static parseMultipleGames(pgnString: string): ParsedGame[] {
    return this.parsePgn(pgnString).games;
  }

  /** As parseMultipleGames, also saying which games could not be read. */
  static parsePgn(pgnString: string): ParsedPgn {
    // Clean input: strip BOM (also as it looks when decoded as Windows-1252) and trim
    let cleanPgn = normalizeMovetext(pgnString.replace(/^(?:\uFEFF|\u00EF\u00BB\u00BF)+/, '')).trim();

    // Sanitize annotation tokens
    cleanPgn = this.sanitizePgn(cleanPgn);

    // Check if input is just moves (no headers)
    const hasHeaders = /^\[/.test(cleanPgn);

    if (!hasHeaders) {
      cleanPgn = `[Event "?"]\n[Site "?"]\n[Date "????.??.??"]\n[Round "?"]\n[White "?"]\n[Black "?"]\n[Result "*"]\n\n${cleanPgn} *`;
    }

    // Split into individual game texts, then parse each one independently
    const gameTexts = this.splitPgnIntoGames(cleanPgn);
    const results: ParsedGame[] = [];
    const skipped: string[] = [];

    gameTexts.forEach((gameText, i) => {
      const parsed = this.parseSingleGameText(gameText);
      const label = labelOf(gameText, i + 1);
      if (parsed && hasUsableStart(parsed)) results.push({ ...parsed, label });
      else skipped.push(label);
    });

    if (results.length === 0) {
      throw new Error('No valid games found in PGN');
    }

    return { games: results, skipped };
  }

  /**
   * Split a multi-game PGN string into individual game strings.
   * Games are separated by a header block (line starting with [Key "Value"])
   * following move text.
   */
  private static splitPgnIntoGames(pgn: string): string[] {
    const games: string[] = [];
    const lines = pgn.split('\n');
    let current: string[] = [];
    let seenMoves = false;

    for (const line of lines) {
      const trimmed = line.trim();
      const isHeader = /^\[\s*\w+\s+"[^"]*"\s*\]$/.test(trimmed);

      // New game starts when we see a header after having seen moves
      if (isHeader && seenMoves) {
        const text = current.join('\n').trim();
        if (text) games.push(text);
        current = [];
        seenMoves = false;
      }

      current.push(line);

      // Non-empty, non-header line = move text
      if (trimmed && !isHeader) {
        seenMoves = true;
      }
    }

    const text = current.join('\n').trim();
    if (text) games.push(text);

    return games;
  }

  /**
   * Try to parse a single game's PGN text. Returns null on failure (skips bad games).
   */
  private static parseSingleGameText(gameText: string): ParsedGame | null {
    try {
      let parsed: any;
      try {
        parsed = parse(gameText, { startRule: 'games' });
      } catch {
        parsed = parse(gameText, { startRule: 'pgn' });
      }

      // Handle array result
      const game = Array.isArray(parsed) ? parsed[0] : parsed;
      if (!game) return null;

      return this.normalizeGameResult(game);
    } catch (error) {
      console.warn('[PGNService] Skipping unparseable game:', error);
      return null;
    }
  }

  /**
   * Normalize parser output into our ParsedGame format
   */
  private static normalizeGameResult(game: any): ParsedGame {
    const rawTags = game.tags || game.headers || {};

    const normalizedHeaders: Record<string, string> = {};
    for (const [key, value] of Object.entries(rawTags)) {
      if (key === 'Date' && typeof value === 'object' && value !== null && 'value' in value) {
        normalizedHeaders[key] = (value as any).value;
      } else if (typeof value === 'string') {
        normalizedHeaders[key] = value;
      } else if (value !== null && value !== undefined) {
        normalizedHeaders[key] = String(value);
      }
    }

    const gameComment = game.gameComment?.comment?.trim() || undefined;

    return {
      headers: normalizedHeaders,
      moves: game.moves || [],
      gameComment,
    };
  }

  /**
   * Convert parsed game to UserGame format
   */
  static toUserGame(parsed: ParsedGame): Omit<UserGame, 'id' | 'pgn' | 'importedAt'> {
    const moves = this.extractMoves(parsed.moves);

    return {
      white: parsed.headers.White || 'Unknown',
      black: parsed.headers.Black || 'Unknown',
      result: parsed.headers.Result || '*',
      date: parsed.headers.Date || new Date().toISOString().split('T')[0],
      event: parsed.headers.Event,
      eco: parsed.headers.ECO,
      moves,
      startFen: parsed.headers.FEN || undefined,
    };
  }

  /**
   * Convert parsed game to MoveTree (with variations)
   */
  static toMoveTree(parsed: ParsedGame): MoveTree {
    const startFen = parsed.headers.FEN || undefined;
    const moveTree = new MoveTree(startFen);

    if (parsed.gameComment) {
      moveTree.setRootComment(parsed.gameComment);
    }

    // Process the moves with variations
    this.drain(this.addParsedMoves(parsed, parsed.moves, moveTree, {}));

    // Reset to start position
    moveTree.goToStart();

    const flatMoves = moveTree.getFlatMoves();
    const variationCount = flatMoves.filter(m => m.isVariationStart).length;
    console.log('PGNService.toMoveTree: Built tree with', flatMoves.length, 'total moves,', variationCount, 'variations');

    return moveTree;
  }

  /**
   * Add a parsed move sequence at the tree's current position. A sequence stops at the
   * first move that cannot be played: anything after it belongs to a different position.
   * Returns where the drill lines end, in the order the text completes them: at each
   * split the variations come before the continuation, as printed.
   */
  private static *addParsedMoves(
    parsed: ParsedGame,
    moves: any[],
    moveTree: MoveTree,
    options: MergeOptions,
    inVariation = false,
    drilled = true,
  ): Generator<void, MoveNode[]> {
    const start = moveTree.getCurrentNode();
    const ends: MoveNode[] = [];
    let end = start;
    let open = drilled;
    let first = true;

    for (const move of moves ?? []) {
      const san = typeof move?.notation === 'string' ? move.notation : move?.notation?.notation;
      if (!san) continue;

      const before = moveTree.getCurrentNode();
      const played = !NULL_MOVES.has(san) && moveTree.addMove(san);
      const node = played ? moveTree.getCurrentNode() : null;
      if (node) {
        this.annotate(node, move);
        options.onNode?.(node);
        yield;
      } else {
        // Authors hang text on a null move; it is about the position it was "played" in
        this.commentOn(moveTree, before, [move.commentMove, move.commentAfter].filter(Boolean).join(' '));
        // Broken sidelines are usually prose; only a cut main line loses training material
        if (!inVariation && !NULL_MOVES.has(san)) parsed.truncated = true;
      }

      // Variations replace this move, so they are sound even when the move itself is not
      if (move.variations?.length) {
        for (const variation of move.variations) {
          moveTree.select(before);
          ends.push(...yield* this.addParsedMoves(parsed, variation, moveTree, options, true, open));
        }
        moveTree.select(node ?? before);
      }

      if (!node) break;
      open = open && (options.drills?.(node, inVariation && first) ?? true);
      if (open) end = node;
      first = false;
    }

    if (end && end !== start) ends.push(end);
    return ends;
  }

  /** Adds to a position's comment; no node means the start. */
  private static commentOn(moveTree: MoveTree, node: MoveNode | null, comment: string | undefined): void {
    if (node) node.comment = joinComments(node.comment, comment);
    else moveTree.setRootComment(joinComments(moveTree.getRootComment(), comment));
  }

  private static annotate(node: MoveNode, move: any): void {
    // Several games can play the same move, each with something of its own to say about it
    node.comment = joinComments(node.comment, commentAround(move.commentMove, node.san, move.commentAfter));
    if (move.commentDiag) {
      this.parseCommentDiag(node, move.commentDiag);
    }
    if (move.nag) {
      const nags = Array.isArray(move.nag) ? move.nag : [move.nag];
      const codes = nags.map((n: string) => parseInt(String(n).replace('$', ''), 10));
      node.nags = [...new Set<number>([...(node.nags ?? []), ...codes])];
    }
  }

  /**
   * Extract SAN moves from parsed game tree (main line only)
   */
  static extractMoves(movesArray: any[]): string[] {
    const moves: string[] = [];

    const traverse = (move: any) => {
      if (!move) return;

      // Extract SAN notation
      if (move.notation) {
        const san = typeof move.notation === 'string'
          ? move.notation
          : move.notation.notation;
        if (san) {
          moves.push(san);
        }
      }

      // Continue to next move (main line only, skip variations for now)
      if (move.next) {
        traverse(move.next);
      }
    };

    // Start traversal
    if (Array.isArray(movesArray)) {
      movesArray.forEach((move: any) => traverse(move));
    }

    return moves;
  }

  /**
   * Extract Lichess-style annotations from the parser's commentDiag object
   */
  private static parseCommentDiag(node: MoveNode, diag: any): void {
    if (diag.eval !== undefined) {
      if (typeof diag.eval === 'string' && diag.eval.startsWith('#')) {
        node.evalMate = parseInt(diag.eval.substring(1), 10);
      } else {
        node.eval = Math.round(Number(diag.eval) * 100);
      }
    }

    if (diag.clk) {
      const parts = String(diag.clk).split(':');
      if (parts.length === 3) {
        node.clock = parseInt(parts[0], 10) * 3600
          + parseInt(parts[1], 10) * 60
          + parseInt(parts[2], 10);
      }
    }

    // @mliebelt/pgn-parser exposes [%cal] as colorArrows and [%csl] as colorFields
    const calRaw = diag.cal ?? diag.colorArrows;
    if (calRaw) {
      const calArr = Array.isArray(calRaw) ? calRaw : [calRaw];
      const arrows = calArr
        .filter((entry: string) => typeof entry === 'string' && entry.length >= 5)
        .map((entry: string) => ({
          color: CAL_COLORS[entry[0]] ?? '#15781B',
          from: entry.substring(1, 3),
          to: entry.substring(3, 5),
        }));
      node.arrows = mergeArrows(node.arrows, arrows);
    }

    const cslRaw = diag.csl ?? diag.colorFields;
    if (cslRaw) {
      const cslArr = Array.isArray(cslRaw) ? cslRaw : [cslRaw];
      const highlights = cslArr
        .filter((entry: string) => typeof entry === 'string' && entry.length >= 3)
        .map((entry: string) => ({
          color: CAL_COLORS[entry[0]] ?? '#15781B',
          square: entry.substring(1, 3),
        }));
      node.highlights = mergeHighlights(node.highlights, highlights);
    }
  }

  /**
   * Merge a parsed game's moves (with annotations) into an existing MoveTree and return
   * where its drill lines end. Leaves the tree at its start position.
   */
  static mergeGameIntoTree(parsed: ParsedGame, moveTree: MoveTree, options: MergeOptions = {}): MoveNode[] {
    return this.drain(this.mergeGameSteps(parsed, moveTree, options));
  }

  /** `mergeGameIntoTree`, pausing after each move so a caller can report progress. */
  static *mergeGameSteps(
    parsed: ParsedGame,
    moveTree: MoveTree,
    options: MergeOptions = {},
  ): Generator<void, MoveNode[]> {
    const anchor = options.anchor ?? null;
    this.commentOn(moveTree, anchor, parsed.gameComment);
    moveTree.select(anchor);
    const ends = yield* this.addParsedMoves(parsed, parsed.moves, moveTree, options);
    moveTree.goToStart();
    return ends;
  }

  private static drain<T>(steps: Generator<void, T>): T {
    let step = steps.next();
    while (!step.done) step = steps.next();
    return step.value;
  }

  /**
   * Extract opening name from headers
   */
  static getOpeningName(parsed: ParsedGame): string | undefined {
    return parsed.headers.Opening || parsed.headers.Event;
  }

  /**
   * Extract ECO code from headers
   */
  static getECO(parsed: ParsedGame): string | undefined {
    return parsed.headers.ECO;
  }

  /**
   * Reconstruct PGN string from parsed game
   */
  static toPGNString(parsed: ParsedGame): string {
    const lines: string[] = [];

    // Add headers
    const headers = parsed.headers || {};
    const headerKeys = Object.keys(headers);

    if (headerKeys.length > 0) {
      for (const key of headerKeys) {
        lines.push(`[${key} "${headers[key]}"]`);
      }
      lines.push(''); // Empty line after headers
    }

    // Add moves (account for custom starting FEN move number and side)
    const moves = this.extractMoves(parsed.moves);
    if (moves.length > 0) {
      let startMoveNum = 1;
      let startIsBlack = false;
      if (headers.FEN) {
        const fenParts = headers.FEN.split(' ');
        startMoveNum = parseInt(fenParts[5] || '1', 10);
        startIsBlack = fenParts[1] === 'b';
      }

      const parts: string[] = [];
      for (let i = 0; i < moves.length; i++) {
        const plyOffset = i + (startIsBlack ? 1 : 0);
        const moveNumber = startMoveNum + Math.floor(plyOffset / 2);
        const isWhiteMove = plyOffset % 2 === 0;

        if (isWhiteMove) {
          parts.push(`${moveNumber}. ${moves[i]}`);
        } else if (i === 0 && startIsBlack) {
          parts.push(`${moveNumber}... ${moves[i]}`);
        } else {
          parts.push(moves[i]);
        }
      }
      lines.push(parts.join(' '));
    }

    // Add result
    const result = headers.Result || '*';
    lines.push(result);

    return lines.join('\n');
  }
}

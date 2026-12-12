import { FlatMove } from '@utils/MoveTree';

/** Small enough that auto-scrolling to a row keeps the current move on a short panel. */
export const ROW_MOVE_LIMIT = 12;

export interface MoveRow {
  key: string;
  depth: number;
  moves: FlatMove[];
  opensVariation: boolean;
  /** How many variations end after this row's last move. */
  closes: number;
}

/**
 * Cut the flat move list into rows a list can virtualize. A row never mixes depths, so a
 * variation interrupted by its own sub-variations spans several rows.
 */
export function buildMoveRows(moves: FlatMove[]): MoveRow[] {
  const rows: MoveRow[] = [];
  const openDepths: number[] = [];
  let row: MoveRow | undefined;

  const closeDownTo = (depth: number) => {
    while (openDepths.length > 0 && openDepths[openDepths.length - 1] >= depth) {
      openDepths.pop();
      rows[rows.length - 1].closes++;
    }
  };

  for (const move of moves) {
    const continues = row !== undefined
      && !move.isVariationStart
      && move.depth === row.depth
      // Breaking only before a White move keeps each pair of moves together
      && (row.moves.length < ROW_MOVE_LIMIT || move.isBlack);

    if (continues) {
      row!.moves.push(move);
      continue;
    }

    closeDownTo(move.isVariationStart ? move.depth : move.depth + 1);
    if (move.isVariationStart) openDepths.push(move.depth);

    row = {
      key: move.id,
      depth: move.depth,
      moves: [move],
      opensVariation: move.isVariationStart,
      closes: 0,
    };
    rows.push(row);
  }

  closeDownTo(1);
  return rows;
}

/** Rows drawn at once: a few screens' worth, far fewer than a large chapter holds. */
export const WINDOW_ROWS = 40;
const ROWS_BEFORE = 15;
const EDGE_ROWS = 3;

export interface RowRange {
  start: number;
  /** Exclusive, and may run past the last row. */
  end: number;
}

export function windowAround(row: number): RowRange {
  const start = Math.max(0, row - ROWS_BEFORE);
  return { start, end: start + WINDOW_ROWS };
}

/** The same object while `row` sits comfortably inside `range`, otherwise a window around it. */
export function keepInWindow(range: RowRange, row: number, rowCount: number): RowRange {
  const nearTop = range.start > 0 && row < range.start + EDGE_ROWS;
  const nearBottom = range.end < rowCount && row >= range.end - EDGE_ROWS;
  return nearTop || nearBottom ? windowAround(row) : range;
}

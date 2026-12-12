import { MoveTree } from '@utils/MoveTree';
import { buildMoveRows, keepInWindow, windowAround, ROW_MOVE_LIMIT, WINDOW_ROWS } from '@utils/moveRows';

function treeOf(lines: string[]): MoveTree {
  const tree = new MoveTree();
  for (const line of lines) {
    tree.goToStart();
    line.split(' ').forEach(san => tree.addMove(san));
  }
  return tree;
}

const describeRows = (tree: MoveTree) =>
  buildMoveRows(tree.getFlatMoves()).map(row =>
    `${row.opensVariation ? '(' : ''}${row.moves.map(m => m.san).join(' ')}${')'.repeat(row.closes)}`);

describe('buildMoveRows', () => {
  it('keeps the rest of a variation that has a sub-variation', () => {
    const tree = treeOf(['e4 e5 Nf3', 'd4 d5 c4 e6', 'd4 Nf6']);

    expect(describeRows(tree)).toEqual(['e4', '(d4 d5', '(Nf6)', 'c4 e6)', 'e5 Nf3']);
  });

  it('closes sibling and nested variations where they end', () => {
    const tree = treeOf(['e4 e5', 'd4 d5', 'd4 Nf6 c4', 'd4 Nf6 Bg5', 'c4']);

    expect(describeRows(tree)).toEqual(['e4', '(d4 d5', '(Nf6 c4', '(Bg5)))', '(c4)', 'e5']);
  });

  it('caps a long line, breaking before a White move', () => {
    const tree = treeOf([Array(10).fill('Nf3 Nf6 Ng1 Ng8').join(' ')]);
    const rows = buildMoveRows(tree.getFlatMoves());

    expect(rows.map(r => r.moves.length)).toEqual([ROW_MOVE_LIMIT, ROW_MOVE_LIMIT, ROW_MOVE_LIMIT, 4]);
    expect(rows[1].moves[0].isBlack).toBe(false);
  });
});

describe('keepInWindow', () => {
  it('stays put while the row is inside, including at the ends of the list', () => {
    const top = windowAround(0);

    expect(keepInWindow(top, 0, 500)).toBe(top);
    expect(keepInWindow(top, 20, 500)).toBe(top);
    expect(keepInWindow(top, WINDOW_ROWS - 1, WINDOW_ROWS)).toBe(top);
  });

  it('moves when the row nears an edge or jumps outside', () => {
    expect(keepInWindow(windowAround(0), WINDOW_ROWS - 1, 500)).toEqual(windowAround(WINDOW_ROWS - 1));
    expect(keepInWindow(windowAround(400), 0, 500)).toEqual(windowAround(0));
  });
});

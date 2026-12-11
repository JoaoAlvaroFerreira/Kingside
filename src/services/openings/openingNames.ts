import { MoveTree, MoveNode } from '@utils/MoveTree';
import { normalizeFen } from '@/types/repertoire.types';

// Loaded on first use: it is only needed while importing, and startup should not pay for it
const nameAt = (fen: string): string | undefined =>
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  (require('./openingNames.json') as Record<string, string>)[normalizeFen(fen)];

/** "Family: Variation, Sub-variation" as its levels. */
const levelsOf = (name: string): string[] => name.split(/[:,]/).map(part => part.trim()).filter(Boolean);

/** For each line of the tree, the name of the deepest named position it passes through. */
function lineNames(tree: MoveTree): string[][] {
  const found: string[][] = [];
  const stack: [MoveNode, string[]][] = tree.getRootMoves().map(node => [node, []]);
  while (stack.length > 0) {
    const [node, inherited] = stack.pop()!;
    const own = nameAt(node.fen);
    const current = own ? levelsOf(own) : inherited;
    if (node.children.length === 0) found.push(current);
    else node.children.forEach(child => stack.push([child, current]));
  }
  return found;
}

/** The most specific opening name that most of the tree's lines share. */
export function openingOf(tree: MoveTree): string[] {
  let lines = lineNames(tree);
  const half = lines.length / 2;
  const shared: string[] = [];
  for (let level = 0; ; level++) {
    const counts = new Map<string, number>();
    for (const line of lines) {
      if (line[level]) counts.set(line[level], (counts.get(line[level]) ?? 0) + 1);
    }
    const [best] = [...counts].sort((a, b) => b[1] - a[1]);
    if (!best || best[1] <= half) return shared;
    shared.push(best[0]);
    lines = lines.filter(line => line[level] === best[0]);
  }
}

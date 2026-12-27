/** The corrections available between building chapters from a file and saving them. */
import { MoveTree, MoveNode, SerializedMoveTree, mergeArrows, mergeHighlights } from '@utils/MoveTree';
import type { Chapter, RepertoireColor } from '@types';
import type { BuiltChapter } from './buildChapters';
import { joinComments } from './comments';

export interface DraftChapter extends BuiltChapter {
  key: string;
}

type Content = Pick<Chapter, 'moveTree' | 'lines'>;

const canMerge = (a: Content, b: Content): boolean => a.moveTree.startFen === b.moveTree.startFen;

function leavesOf(nodes: MoveNode[]): MoveNode[] {
  return nodes.flatMap(node => (node.children.length ? leavesOf(node.children) : [node]));
}

/** Adds the second chapter's moves and lines to the first. Both must start alike. */
function mergeContent(base: Content, extra: Content): { moveTree: SerializedMoveTree; lines?: string[] } {
  const tree = MoveTree.fromJSON(base.moveTree);
  // A chapter without saved lines drills every branch; say so before adding to it
  const baseLines = base.lines ?? leavesOf(tree.getRootMoves()).map(node => node.id);
  const added = new Map<string, MoveNode>();

  const graft = (nodes: MoveNode[], parent: MoveNode | null) => {
    for (const node of nodes) {
      tree.select(parent);
      if (!tree.addMove(node.san)) continue;
      const target = tree.getCurrentNode()!;
      target.comment = joinComments(target.comment, node.comment);
      target.nags ??= node.nags;
      target.arrows = mergeArrows(target.arrows, node.arrows);
      target.highlights = mergeHighlights(target.highlights, node.highlights);
      target.eval ??= node.eval;
      added.set(node.id, target);
      graft(node.children, target);
    }
  };
  const other = MoveTree.fromJSON(extra.moveTree);
  graft(other.getRootMoves(), null);
  tree.goToStart();
  tree.setRootComment(joinComments(tree.getRootComment(), other.getRootComment()));

  if (!base.lines && !extra.lines) return { moveTree: tree.toJSON() };

  const extraLines = extra.lines ?? leavesOf(other.getRootMoves()).map(node => node.id);
  const nodes = new Map<string, MoveNode>();
  const queue = [...tree.getRootMoves()];
  while (queue.length > 0) {
    const node = queue.pop()!;
    nodes.set(node.id, node);
    queue.push(...node.children);
  }
  const ends = [
    ...baseLines.map(id => nodes.get(id)),
    ...extraLines.map(id => added.get(id)),
  ].filter((node): node is MoveNode => !!node);

  const passedThrough = new Set<MoveNode>();
  for (const end of ends) {
    for (let up = end.parent; up; up = up.parent) passedThrough.add(up);
  }
  return {
    moveTree: tree.toJSON(),
    lines: [...new Set(ends.filter(end => !passedThrough.has(end)).map(end => end.id))],
  };
}

export function moveChapter(chapters: DraftChapter[], key: string, by: -1 | 1): DraftChapter[] {
  const from = chapters.findIndex(chapter => chapter.key === key);
  const to = from + by;
  if (from < 0 || to < 0 || to >= chapters.length) return chapters;
  const moved = [...chapters];
  [moved[from], moved[to]] = [moved[to], moved[from]];
  return moved;
}

/**
 * Merges the selected chapters into the first of them. One that starts from a different
 * position cannot share its tree and stays where it is.
 */
export function mergeSelected(chapters: DraftChapter[], keys: Set<string>): DraftChapter[] {
  const target = chapters.find(chapter => keys.has(chapter.key));
  if (!target) return chapters;
  const joining = chapters.filter(c => c !== target && keys.has(c.key) && canMerge(target, c));
  const merged = joining.reduce<DraftChapter>(
    (base, next) => ({ ...base, ...mergeContent(base, next) } as DraftChapter), target
  );
  return chapters
    .filter(chapter => !joining.includes(chapter))
    .map(chapter => (chapter === target ? merged : chapter));
}

/** The existing chapter a new one would be folded into: same name and start. */
export const matchingChapter = (existing: Chapter[], draft: BuiltChapter): Chapter | undefined =>
  existing.find(chapter => chapter.name === draft.name && canMerge(chapter, draft));

/**
 * Existing chapters keep their ids, and so their training history; new names are added
 * after them.
 */
export function addChapters(
  existing: Chapter[],
  drafts: BuiltChapter[],
  newId: () => string,
): Chapter[] {
  const result = [...existing];
  const now = new Date();
  let order = Math.max(-1, ...existing.map(chapter => chapter.order)) + 1;

  for (const draft of drafts) {
    const match = matchingChapter(existing, draft);
    if (match) {
      const index = result.findIndex(chapter => chapter.id === match.id);
      result[index] = { ...result[index], ...mergeContent(result[index], draft), updatedAt: now };
    } else {
      result.push({
        id: newId(),
        name: draft.name,
        pgn: '',
        moveTree: draft.moveTree,
        lines: draft.lines,
        order: order++,
        createdAt: now,
        updatedAt: now,
      });
    }
  }
  return result;
}

/** Positions needed before the shape of a file says anything about its side. */
const MIN_BRANCHINGS = 10;
const CLEAR_ASYMMETRY = 1.5;

/**
 * A repertoire answers many opponent moves with one of its own, so the side that branches
 * far less is the one it was written for. Undefined when neither clearly does.
 */
export function suggestColor(chapters: BuiltChapter[]): RepertoireColor | undefined {
  const seen = { white: 0, black: 0 };
  const split = { white: 0, black: 0 };
  const visit = (children: any[]) => {
    if (children.length === 0) return;
    const side = children[0].isBlack ? 'black' : 'white';
    seen[side]++;
    if (children.length > 1) split[side]++;
    children.forEach(child => visit(child.children));
  };
  chapters.forEach(chapter => visit(chapter.moveTree.rootMoves));

  if (split.white + split.black < MIN_BRANCHINGS) return undefined;
  const white = split.white / (seen.white || 1);
  const black = split.black / (seen.black || 1);
  if (white * CLEAR_ASYMMETRY <= black) return 'white';
  if (black * CLEAR_ASYMMETRY <= white) return 'black';
  return undefined;
}

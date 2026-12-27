/** Writes a repertoire as PGN: one game per chapter, with everything a PGN can carry. */
import type { SerializedMoveNode, SerializedMoveTree } from '@utils/MoveTree';
import { Repertoire, normalizeFen } from '@/types/repertoire.types';
import { CAL_COLORS } from '@/types/annotation.types';
import { START_FEN } from './startFen';

const MAX_LINE = 80;

const colorCode = (hex: string): string =>
  Object.keys(CAL_COLORS).find(code => CAL_COLORS[code] === hex) ?? 'G';

/** Braces would end the comment early, and a line starting with % is not read at all. */
const plain = (text: string): string =>
  text.replace(/\{/g, '(').replace(/\}/g, ')').replace(/^%/gm, ' %');

/** Quotes and backslashes in a header value are not read back reliably. */
const header = (key: string, value: string): string =>
  `[${key} "${value.replace(/"/g, "'").replace(/\\/g, '/').replace(/\s+/g, ' ').trim()}"]`;

function clockText(seconds: number): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(seconds / 3600)}:${two(Math.floor(seconds / 60) % 60)}:${two(Math.floor(seconds % 60))}`;
}

function commentOf(node: SerializedMoveNode): string | null {
  const parts: string[] = [];
  if (node.highlights?.length) {
    parts.push(`[%csl ${node.highlights.map(h => colorCode(h.color) + h.square).join(',')}]`);
  }
  if (node.arrows?.length) {
    parts.push(`[%cal ${node.arrows.map(a => colorCode(a.color) + a.from + a.to).join(',')}]`);
  }
  if (node.evalMate != null) parts.push(`[%eval #${node.evalMate}]`);
  else if (node.eval != null) parts.push(`[%eval ${(node.eval / 100).toFixed(2)}]`);
  if (node.clock != null) parts.push(`[%clk ${clockText(node.clock)}]`);
  if (node.comment) parts.push(plain(node.comment));
  return parts.length > 0 ? `{${parts.join(' ')}}` : null;
}

/** One move with its marks. Black's needs a number whenever something came in between. */
function moveTokens(node: SerializedMoveNode, comment: string | null, interrupted: boolean): string[] {
  const tokens = [node.san, ...(node.nags ?? []).map(nag => `$${nag}`)];
  if (!node.isBlack) tokens.unshift(`${node.moveNumber}.`);
  else if (interrupted) tokens.unshift(`${node.moveNumber}...`);
  if (comment) tokens.push(comment);
  return tokens;
}

/** The first of `siblings` and what follows it, the others as variations right after it. */
function lineTokens(siblings: SerializedMoveNode[], startInterrupted: boolean): string[] {
  const tokens: string[] = [];
  let interrupted = startInterrupted;
  let next = siblings;
  while (next.length > 0) {
    const [main, ...others] = next;
    const comment = commentOf(main);
    tokens.push(...moveTokens(main, comment, interrupted));
    for (const other of others) {
      const otherComment = commentOf(other);
      const inner = [
        ...moveTokens(other, otherComment, true),
        ...lineTokens(other.children, !!otherComment),
      ];
      inner[0] = `(${inner[0]}`;
      inner[inner.length - 1] += ')';
      for (const token of inner) tokens.push(token);
    }
    interrupted = others.length > 0 || !!comment;
    next = main.children;
  }
  return tokens;
}

function wrap(tokens: string[]): string {
  const lines: string[] = [];
  let line = '';
  for (const token of tokens) {
    if (line && line.length + token.length >= MAX_LINE) {
      lines.push(line);
      line = token;
    } else {
      line = line ? `${line} ${token}` : token;
    }
  }
  return [...lines, line].join('\n');
}

export function repertoireToPgn(repertoire: Pick<Repertoire, 'name' | 'color' | 'chapters'>): string {
  return repertoire.chapters
    .filter(chapter => chapter.moveTree?.rootMoves)
    .sort((a, b) => a.order - b.order)
    .map(chapter => {
      const tree = chapter.moveTree as SerializedMoveTree;
      const headers = [
        header('Event', repertoire.name),
        header('Site', '?'),
        header('Date', '????.??.??'),
        header('Round', '?'),
        header('White', chapter.name),
        header('Black', '?'),
        header('Result', '*'),
        header('ChapterName', chapter.name),
        header('Orientation', repertoire.color),
      ];
      if (tree.startFen && normalizeFen(tree.startFen) !== START_FEN) {
        headers.push(header('SetUp', '1'), header('FEN', tree.startFen));
      }
      const intro = tree.rootComment ? [`{${plain(tree.rootComment)}}`] : [];
      const movetext = wrap([...intro, ...lineTokens(tree.rootMoves, false), '*']);
      return `${headers.join('\n')}\n\n${movetext}\n`;
    })
    .join('\n');
}

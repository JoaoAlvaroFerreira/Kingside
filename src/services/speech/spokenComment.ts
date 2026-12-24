import { spokenMove } from './spokenMove';

const MOVE = /(?:\b\d+\s*\.(?:\s*\.\s*\.|\s*…)?\s*)?\b(O-O-O|O-O|[NBRQK][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8]|[a-h][1-8])((?:=[NBRQ])?[+#]?)(?![\w])[!?]*/g;

/** Longest first, or "+-" would be read as "+". */
const SIGNS: Array<[RegExp, string]> = [
  [/\+[-−–]|\u2A72/g, 'White is winning'],
  [/[-−–]\+/g, 'Black is winning'],
  [/±/g, 'White is better'],
  [/∓/g, 'Black is better'],
  [/\+\/?=|⩲/g, 'slightly better for White'],
  [/=\/?\+|⩱/g, 'slightly better for Black'],
  [/∞/g, 'unclear'],
  [/(^|\s)=(?=[\s.,;)]|$)/g, '$1equal'],
];

/** A comment as a person would read it out: moves in words, signs in words, marks dropped. */
export function spokenComment(comment: string): string {
  let text = comment
    .replace(/\[%[^\]]*\]/g, ' ')
    .replace(/0-0-0/g, 'O-O-O')
    .replace(/0-0/g, 'O-O')
    .replace(MOVE, (_, move: string, ending: string) => ` ${spokenMove(move + ending)}`);
  for (const [sign, words] of SIGNS) text = text.replace(sign, words);
  return text
    .replace(/(^|\s)[!?]+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/ ([.,;:)])/g, '$1')
    .trim();
}

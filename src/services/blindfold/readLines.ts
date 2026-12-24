import { Line } from '@types';
import { spokenComment } from '@services/speech/spokenComment';
import { spokenMove } from '@services/speech/spokenMove';

const LINE_GAP_MS = 1500;
/** Android refuses texts over about 4,000 characters. */
const LONGEST_TEXT = 3000;

export interface ReadingPlace {
  line: number;
  /** Moves of that line already said. */
  moves: number;
}

interface Reader {
  say: (text: string) => Promise<void>;
  wait: (ms: number) => Promise<void>;
  /** Called as a move starts being said, so the screen follows the voice. */
  onPlace: (place: ReadingPlace) => void;
  /** Asked again each time, so a change applies to what comes next. */
  settings: () => { readComments: boolean; pauseMs: number };
  isCancelled: () => boolean;
}

/** Reads lines aloud one after the other from `start`. True when it reached the end. */
export async function readLines(lines: Line[], start: ReadingPlace, reader: Reader): Promise<boolean> {
  const { say, wait, onPlace, settings, isCancelled } = reader;
  for (let line = start.line; line < lines.length; line++) {
    const { moves } = lines[line];
    for (let i = line === start.line ? start.moves : 0; i < moves.length; i++) {
      onPlace({ line, moves: i + 1 });
      await say(spokenMove(moves[i].san));
      if (isCancelled()) return false;

      const comment = moves[i].comment ? spokenComment(moves[i].comment!) : '';
      for (const part of comment.match(new RegExp(`[^]{1,${LONGEST_TEXT}}(?=\\s|$)`, 'g')) ?? []) {
        if (!settings().readComments) break;
        await say(part);
        if (isCancelled()) return false;
      }

      await wait(settings().pauseMs);
      if (isCancelled()) return false;
    }
    if (line < lines.length - 1) {
      await wait(LINE_GAP_MS);
      if (isCancelled()) return false;
    }
  }
  return true;
}

import { Chess } from 'chess.js';
import { Line, normalizeFen } from '@types';
import { spokenMove } from '@services/speech/spokenMove';
import { LineExtractor } from '@services/training/LineExtractor';

export interface Announcement {
  text: string;
  speech: string;
}

interface NumberedMove { san: string; moveNumber: number; isBlack: boolean }

const START = normalizeFen(new Chess().fen());

export function moveText(moves: NumberedMove[]): string {
  return moves.map((move, i) => {
    if (!move.isBlack) return `${move.moveNumber}. ${move.san}`;
    return i === 0 ? `${move.moveNumber}... ${move.san}` : move.san;
  }).join(' ');
}

export const announceMoves = (moves: NumberedMove[]): Announcement => ({
  text: moveText(moves),
  speech: moves.map(move => spokenMove(move.san)).join(', '),
});

/**
 * What has to be said before the user can answer: the moves since `knownFen`, the last
 * position they followed, or the whole way there when this line did not pass through it.
 */
export function announceDrillPosition(line: Line, answered: number, knownFen: string | null): Announcement {
  const played = LineExtractor.revealedMoves(line, answered);
  const known = played.findIndex(move => move.fen === knownFen);
  const { text, speech } = announceMoves(played.slice(known + 1));
  if (known >= 0) return { text, speech };

  if (normalizeFen(line.moves[0].preFen) !== START) {
    return {
      text: `${text}\nThis line starts from a later position. Hold the button below to see it.`.trim(),
      speech,
    };
  }
  return played.length > 0 ? { text, speech } : { text: 'Starting position', speech: 'Starting position' };
}

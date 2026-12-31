import { Chess } from 'chess.js';
import { gameCandidates } from '@services/books/gameCandidates';
import { ComputerSettings } from './computerSettings';
import { maiaMove } from './maia';
import { pickWeighted } from './pickWeighted';

/** A move played once may be the mistake that lost that game. */
const MIN_MASTER_GAMES = 2;

export interface ComputerMove {
  san: string;
  source: 'masters' | 'maia';
}

/** `fens` runs oldest to newest and ends with the position to move in. */
export async function chooseComputerMove(
  fens: string[], { elo, followMasters }: ComputerSettings
): Promise<ComputerMove> {
  if (followMasters) {
    const fen = fens[fens.length - 1];
    const legal = new Set(new Chess(fen).moves());
    const played = (await gameCandidates('master', fen, false))
      .filter(c => c.count >= MIN_MASTER_GAMES && legal.has(c.move));
    if (played.length > 0) {
      return { san: pickWeighted(played.map(c => ({ move: c.move, weight: c.count }))), source: 'masters' };
    }
  }
  return { san: await maiaMove(fens, elo), source: 'maia' };
}

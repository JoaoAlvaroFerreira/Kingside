/**
 * Maia-3: predicts what a human of a given rating would play. Runs as a separate program
 * (MaiaEngine.kt, cpp/maia); this side supplies the legal moves and draws one by its odds.
 */

import { NativeModules } from 'react-native';
import { Chess } from 'chess.js';
import { pickWeighted } from './pickWeighted';

interface NativeMaia {
  predict(request: string): Promise<string>;
  stop(): void;
}

const native: NativeMaia | undefined = NativeModules.Maia;

/** Lichess ratings, which is what Maia was trained on. */
export const MAIA_LEVELS = [1100, 1300, 1500, 1700, 1900, 2100, 2300, 2500];

/** How many positions the model looks at. */
const HISTORY = 8;

/** `fens` runs oldest to newest and ends with the position to move in. Returns SAN. */
export async function maiaMove(fens: string[], elo: number, random = Math.random): Promise<string> {
  if (!native) throw new Error('Maia is not available on this device');

  const recent = fens.slice(-HISTORY);
  const sanByUci = new Map(
    new Chess(recent[recent.length - 1])
      .moves({ verbose: true })
      .map(m => [m.from + m.to + (m.promotion ?? ''), m.san])
  );
  const answer = await native.predict(`${elo} ${elo};${[...sanByUci.keys()].join(' ')};${recent.join(';')}`);

  const fields = answer.split(' ');
  const odds = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const san = sanByUci.get(fields[i]);
    if (san) odds.push({ move: san, weight: Number(fields[i + 1]) });
  }
  if (odds.length === 0) throw new Error('Maia gave no move');
  return pickWeighted(odds, random);
}

export function stopMaia(): void {
  native?.stop();
}

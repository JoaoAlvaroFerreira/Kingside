/** What went right in the latest games: personal bests, and moves remembered after a miss. */

import { RepertoireColor, UserGame } from '@types';
import { ecoFamily } from '@services/openings/ecoFamilies';
import { CheckedGame } from './recentGames';

export const RECORDS_SETTING = 'bookMoveRecords';

interface BookRecordEntry {
  bookMoves: number;
  gameId: string;
  /** False for the first game in an opening, which had nothing to beat. */
  beatEarlier: boolean;
}

/** The most book moves in one game, per colour and opening. */
export type BookMoveRecords = Record<string, BookRecordEntry>;

export type Highlight =
  | { kind: 'record'; game: UserGame; opening: string; bookMoves: number }
  | { kind: 'remembered'; game: UserGame; ply: number; san: string; missedOn: string };

const recordKey = (color: RepertoireColor, opening: string) => `${color} ${opening}`;

/** Records after these games, given newest first. */
export function updateRecords(records: BookMoveRecords, checked: CheckedGame[]): BookMoveRecords {
  const updated = { ...records };
  for (const { game, color, bookMoves } of [...checked].reverse()) {
    const opening = ecoFamily(game.eco);
    if (!opening || bookMoves === 0) continue;
    const key = recordKey(color, opening);
    const best = updated[key];
    if (best && bookMoves <= best.bookMoves) continue;
    const sameGame = best?.gameId === game.id;
    updated[key] = { bookMoves, gameId: game.id, beatEarlier: sameGame ? best.beatEarlier : !!best };
  }
  return updated;
}

export function findHighlights(checked: CheckedGame[], records: BookMoveRecords): Highlight[] {
  const highlights: Highlight[] = [];
  const praised = new Set<string>();

  checked.forEach(({ game, color, bookMoves, recalled }, i) => {
    const opening = ecoFamily(game.eco);
    const record = opening && records[recordKey(color, opening)];
    if (opening && record && record.beatEarlier && record.gameId === game.id) {
      highlights.push({ kind: 'record', game, opening, bookMoves });
    }

    for (const { fen, ply, san } of recalled) {
      const key = `${color} ${fen}`;
      const missed = !praised.has(key) && checked.slice(i + 1).find(
        older => older.color === color && older.outcome.kind === 'missed' && older.outcome.fen === fen
      );
      if (!missed) continue;
      praised.add(key);
      highlights.push({ kind: 'remembered', game, ply, san, missedOn: missed.game.date });
    }
  });
  return highlights;
}

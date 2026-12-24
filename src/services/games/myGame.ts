import { Chess } from 'chess.js';
import { UserGame } from '@types';
import { buildPgn } from '@services/database/gameStorage';

const START_FEN = new Chess().fen();

/** Never an online username: these games were not played there. */
export const DEFAULT_USER_NAME = 'User';
export const DEFAULT_OPPONENT_NAME = 'Opponent';

const isMissing = (name: string) => ['', '?', 'Unknown'].includes(name.trim());

/** Names for an imported game that has none. White faces the user when it opens, so White is theirs. */
export function nameImported<T extends Pick<UserGame, 'white' | 'black'>>(game: T, userName: string): T {
  if (!isMissing(game.white) || !isMissing(game.black)) return game;
  return { ...game, white: userName.trim() || DEFAULT_USER_NAME, black: DEFAULT_OPPONENT_NAME };
}

/**
 * The side the player had, when their name in Settings tells. Null means ask: a game from the
 * Analysis Board, or an import whose names were filled in, may not have been played as named.
 */
export function savedGameColor(game: UserGame, userName: string): 'white' | 'black' | null {
  if (game.id.startsWith('maia-')) return game.white.startsWith('Maia (') ? 'black' : 'white';
  if (game.id.startsWith('board-') || game.black === DEFAULT_OPPONENT_NAME) return null;
  const me = (userName.trim() || DEFAULT_USER_NAME).toLowerCase();
  if (game.white.trim().toLowerCase() === me) return 'white';
  if (game.black.trim().toLowerCase() === me) return 'black';
  return null;
}

export interface MyGame {
  source: 'maia' | 'board';
  playedAs: 'white' | 'black';
  /** As set in Settings; empty means the default. */
  userName: string;
  opponent: string;
  result: string;
  moves: string[];
  startFen: string;
}

/** A game played or typed in here, in the form imported games have. */
export function toUserGame({ source, playedAs, userName, opponent, result, moves, startFen }: MyGame, now = new Date()): UserGame {
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0'));
  const me = userName.trim() || DEFAULT_USER_NAME;
  const fields = {
    white: playedAs === 'white' ? me : opponent,
    black: playedAs === 'white' ? opponent : me,
    result,
    date: day.join('.'),
    startFen: startFen === START_FEN ? undefined : startFen,
  };
  return {
    ...fields,
    id: `${source}-${now.getTime()}`,
    moves,
    pgn: buildPgn(fields, moves),
    importedAt: now,
  };
}

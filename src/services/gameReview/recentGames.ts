/**
 * The player's latest online games, checked against their repertoire.
 */

import {
  FetchSpec, GameSourceId, isRepertoireActive, Line, LineStats, Repertoire, RepertoireColor, UserGame,
} from '@types';
import { DatabaseService } from '@services/database/DatabaseService';
import { getGameSource, scanGame } from '@services/gameSources';
import { GOOD, TrainingService } from '@services/training/TrainingService';
import {
  buildRepertoireIndex, checkGame, finishedLines, GameCheck, GameOutcome, RepertoireIndex,
} from './repertoireDeviation';
import { BookMoveRecords, RECORDS_SETTING } from './highlights';

export type PlayerAccounts = Partial<Record<GameSourceId, string>>;

export const ACCOUNTS_SETTING = 'playerAccounts';
/** Ids of the last fetch, so the list survives a restart and follows repertoire edits. */
export const RECENT_IDS_SETTING = 'recentGameIds';
/** Games already counted towards training, so checking them again changes nothing. */
export const SCHEDULED_IDS_SETTING = 'recentGameScheduledIds';

export const RECENT_GAME_COUNT = 20;
/** An early miss has hundreds of lines behind it; only this many are made due. */
const LINES_PER_MISS = 5;

export interface CheckedGame extends GameCheck {
  game: UserGame;
  color: RepertoireColor;
  finished: Line[];
}

export type MissedOutcome = Extract<GameOutcome, { kind: 'missed' }>;

/** One forgotten move, however many games it was forgotten in. */
export interface Miss {
  color: RepertoireColor;
  outcome: MissedOutcome;
  games: UserGame[];
}

export function playerColor(game: UserGame, accounts: PlayerAccounts): RepertoireColor | null {
  const names = Object.values(accounts).map(n => n?.trim().toLowerCase()).filter(Boolean);
  if (names.includes(game.white.toLowerCase())) return 'white';
  if (names.includes(game.black.toLowerCase())) return 'black';
  return null;
}

export function toUserGame(pgn: string): UserGame {
  const { headers, moves } = scanGame(pgn);
  const date = headers.UTCDate || headers.Date || '';
  // Both sites give each game a permanent URL, so fetching it again replaces it
  const url = headers.Link || headers.Site || '';
  return {
    id: url.includes('/') ? url : `${headers.White}-${headers.Black}-${date}-${headers.UTCTime}`,
    pgn,
    white: headers.White || '?',
    black: headers.Black || '?',
    result: headers.Result || '*',
    date,
    event: headers.Event,
    site: url,
    eco: headers.ECO,
    moves,
    startFen: headers.FEN,
    importedAt: new Date(),
  };
}

function playedAt(game: UserGame): string {
  const time = /\[UTCTime "([^"]*)"\]/.exec(game.pgn)?.[1] ?? '';
  return `${game.date} ${time}`;
}

function wasPlayedAfter(game: UserGame, date: Date | undefined): boolean {
  if (!date) return true;
  const [day, time] = playedAt(game).split(' ');
  const played = Date.parse(`${day.replace(/\./g, '-')}T${time || '00:00:00'}Z`);
  return played > new Date(date).getTime();
}

/** Newest first. */
export const latestGames = (games: UserGame[], count = RECENT_GAME_COUNT): UserGame[] =>
  [...games].sort((a, b) => playedAt(b).localeCompare(playedAt(a))).slice(0, count);

/** An account's games since a moment, or its latest ones the first time. */
export async function fetchNewGames(
  source: GameSourceId, username: string, since: Date | undefined, signal: AbortSignal
): Promise<UserGame[]> {
  const spec: FetchSpec = {
    accounts: [],
    // Bullet mistakes say more about the clock than about the repertoire
    speeds: ['blitz', 'rapid', 'classical', 'correspondence'],
    ratedOnly: false,
    standardOnly: true,
    since,
  };
  const account = { source, username };
  const from = getGameSource(source);
  const pgns: string[] = [];
  if (since) {
    for (const period of await from.listPeriods(spec, account, signal)) {
      pgns.push(...await from.fetchPeriod(spec, account, period, signal));
    }
  } else {
    pgns.push(...await from.fetchRecent(spec, account, RECENT_GAME_COUNT, signal));
  }
  return pgns.map(toUserGame).filter(game => game.moves.length > 0);
}

/** What the last update left behind, for the store to hold. */
export async function loadRecentGames() {
  const [playerAccounts, ids, bookMoveRecords] = await Promise.all([
    DatabaseService.getSetting<PlayerAccounts>(ACCOUNTS_SETTING),
    DatabaseService.getSetting<string[]>(RECENT_IDS_SETTING),
    DatabaseService.getSetting<BookMoveRecords>(RECORDS_SETTING),
  ]);
  const games = await Promise.all((ids ?? []).map(id => DatabaseService.getUserGameById(id)));
  return {
    playerAccounts: playerAccounts ?? {},
    recentGames: games.filter((game): game is UserGame => game !== null),
    bookMoveRecords: bookMoveRecords ?? {},
  };
}

export function checkGames(
  games: UserGame[],
  accounts: PlayerAccounts,
  repertoires: Repertoire[]
): CheckedGame[] {
  const active = repertoires.filter(isRepertoireActive);
  const indexes: Partial<Record<RepertoireColor, RepertoireIndex>> = {};
  const checked: CheckedGame[] = [];
  for (const game of games) {
    const color = playerColor(game, accounts);
    if (!color) continue;
    indexes[color] ??= buildRepertoireIndex(active, color);
    const check = checkGame(game.moves, color, indexes[color]!, game.startFen);
    checked.push({ game, color, ...check, finished: finishedLines(check.recalled, indexes[color]!) });
  }
  return checked;
}

/** Misses of the same position together, the most repeated first, then the most recent. */
export function groupMisses(checked: CheckedGame[]): Miss[] {
  const misses = new Map<string, Miss>();
  for (const { game, color, outcome } of checked) {
    if (outcome.kind !== 'missed') continue;
    const key = `${color} ${outcome.fen}`;
    const miss = misses.get(key);
    if (miss) miss.games.push(game);
    else misses.set(key, { color, outcome, games: [game] });
  }
  return [...misses.values()].sort((a, b) => b.games.length - a.games.length);
}

/** Stats rows that make the lines through a miss due now. */
export function dueRows(lines: Line[], existing: LineStats[], now: Date): LineStats[] {
  return lines.slice(0, LINES_PER_MISS).map(line => {
    const stats = existing.find(s => s.lineId === line.id) ?? {
      lineId: line.id,
      repertoireId: line.repertoireId,
      chapterId: line.chapterId,
      easeFactor: 2.5,
      totalDrills: 0,
      correctCount: 0,
      mistakeCount: 0,
    };
    // Counted as a mistake so "Recommended" ranks it up too
    return {
      ...stats,
      interval: 0,
      repetitions: 0,
      nextReviewDate: now,
      totalDrills: stats.totalDrills + 1,
      mistakeCount: stats.mistakeCount + 1,
    };
  });
}

/**
 * Stats rows for due lines the player got right from start to end in a real game, which is as
 * good as a drill. Only due ones: a favourite line played daily would otherwise drift years away.
 */
export function creditRows(checked: CheckedGame[], existing: LineStats[], now: Date): LineStats[] {
  const credited = new Map<string, LineStats>();
  for (const { game, finished } of checked) {
    for (const line of finished) {
      const stats = existing.find(s => s.lineId === line.id);
      const due = stats && new Date(stats.nextReviewDate) <= now;
      if (!due || credited.has(line.id) || !wasPlayedAfter(game, stats.lastReviewDate)) continue;
      credited.set(line.id, TrainingService.applyRating(line, GOOD, existing, 0));
    }
  }
  return [...credited.values()];
}

import { DatabaseService } from '@services/database/DatabaseService';
import { useStore } from '@store';
import { GameSourceId } from '@types';
import { BookMoveRecords, RECORDS_SETTING, updateRecords } from './highlights';
import {
  ACCOUNTS_SETTING, CheckedGame, checkGames, creditRows, dueRows, fetchNewGames, groupMisses,
  latestGames, PlayerAccounts, RECENT_IDS_SETTING, SCHEDULED_IDS_SETTING,
} from './recentGames';

/** When each account was last read to the end, so the next update starts there. */
const UPDATED_SETTING = 'gamesUpdatedAt';

const accountKey = (source: GameSourceId, username: string) => `${source}:${username.trim().toLowerCase()}`;

async function updateTraining(results: CheckedGame[]): Promise<void> {
  const { updateLineStats } = useStore.getState();
  const done = new Set((await DatabaseService.getSetting<string[]>(SCHEDULED_IDS_SETTING)) ?? []);
  const now = new Date();
  const fresh = results.filter(c => !done.has(c.game.id));
  // Before the misses, so a line both played and forgotten ends up due
  for (const row of creditRows(fresh, useStore.getState().lineStats, now)) await updateLineStats(row);
  for (const miss of groupMisses(fresh)) {
    for (const row of dueRows(miss.outcome.lines, useStore.getState().lineStats, now)) {
      await updateLineStats(row);
    }
  }
  fresh
    .filter(c => c.outcome.kind === 'missed' || c.finished.length > 0)
    .forEach(c => done.add(c.game.id));
  await DatabaseService.saveSetting(SCHEDULED_IDS_SETTING, [...done].slice(-500));
}

/**
 * Adds what the player has played online since the last update, and checks the latest games
 * against the repertoire. Returns how many games are new.
 */
export async function updateMyGames(accounts: PlayerAccounts, signal: AbortSignal): Promise<number> {
  useStore.setState({ updatingGames: true });
  try {
    return await update(accounts, signal);
  } finally {
    useStore.setState({ updatingGames: false });
  }
}

async function update(accounts: PlayerAccounts, signal: AbortSignal): Promise<number> {
  const { userGamesCount, addUserGames, repertoires, recentGames, playerAccounts } = useStore.getState();
  await DatabaseService.saveSetting(ACCOUNTS_SETTING, accounts);

  const startedAt = Date.now();
  // With every game deleted there is nothing to carry on from
  const updatedAt = userGamesCount === 0 ? {}
    : (await DatabaseService.getSetting<Record<string, number>>(UPDATED_SETTING)) ?? {};
  const names = (Object.entries(accounts) as [GameSourceId, string][]).filter(([, name]) => name?.trim());

  const fetched = [];
  for (const [source, username] of names) {
    const since = updatedAt[accountKey(source, username)];
    fetched.push(...await fetchNewGames(source, username, since ? new Date(since) : undefined, signal));
  }

  const stored = await Promise.all(fetched.map(game => DatabaseService.getUserGameById(game.id)));
  // The Game List puts the last import on top, so the newest game has to be the last one
  const added = latestGames(fetched.filter((_, i) => !stored[i]), fetched.length).reverse()
    .map((game, i) => ({ ...game, importedAt: new Date(startedAt + i) }));
  if (added.length > 0) await addUserGames(added);

  const sameAccounts = JSON.stringify(accounts) === JSON.stringify(playerAccounts);
  const known = new Map([...(sameAccounts ? recentGames : []), ...fetched].map(game => [game.id, game]));
  const latest = latestGames([...known.values()]);
  await DatabaseService.saveSetting(RECENT_IDS_SETTING, latest.map(game => game.id));

  const results = checkGames(latestGames(fetched, fetched.length), accounts, repertoires);
  await updateTraining(results);
  const records = updateRecords(
    (await DatabaseService.getSetting<BookMoveRecords>(RECORDS_SETTING)) ?? {}, results
  );
  await DatabaseService.saveSetting(RECORDS_SETTING, records);
  // Last: an update that failed half-way starts from the same place again
  await DatabaseService.saveSetting(UPDATED_SETTING, {
    ...updatedAt,
    ...Object.fromEntries(names.map(([source, name]) => [accountKey(source, name), startedAt])),
  });
  useStore.setState({ playerAccounts: accounts, recentGames: latest, bookMoveRecords: records });
  return added.length;
}

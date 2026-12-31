const mockSettings = new Map<string, unknown>();
const mockStored = new Map<string, unknown>();
jest.mock('@services/database/DatabaseService', () => ({
  DatabaseService: {
    getSetting: async (key: string) => mockSettings.get(key) ?? null,
    saveSetting: async (key: string, value: unknown) => { mockSettings.set(key, value); },
    getUserGameById: async (id: string) => mockStored.get(id) ?? null,
  },
}));
const mockSource = { listPeriods: jest.fn(), fetchPeriod: jest.fn(), fetchRecent: jest.fn() };
jest.mock('@services/gameSources', () => ({
  ...jest.requireActual('@services/gameSources/pgnScan'),
  getGameSource: () => mockSource,
}));
let mockState: any;
jest.mock('@store', () => ({
  useStore: { getState: () => mockState, setState: (changes: any) => { mockState = { ...mockState, ...changes }; } },
}));

import { updateMyGames } from '../updateGames';

const pgn = (id: number, day: string) => `[White "me"]
[Black "you"]
[Site "https://example.org/${id}"]
[Result "1-0"]
[UTCDate "2026.12.${day}"]
[UTCTime "10:00:00"]

1. e4 e5 1-0`;
const signal = new AbortController().signal;
const accounts = { lichess: 'me' };
const addedIds = () => mockState.addUserGames.mock.calls.flatMap(([games]: any) => games.map((g: any) => g.id));

beforeEach(() => {
  mockSettings.clear();
  mockStored.clear();
  Object.values(mockSource).forEach(mock => mock.mockReset());
  mockState = {
    userGamesCount: 5, repertoires: [], lineStats: [], recentGames: [], playerAccounts: {},
    updateLineStats: jest.fn(),
    addUserGames: jest.fn(async games => games.forEach((g: any) => mockStored.set(g.id, g))),
  };
});

it('takes the latest games first, then only what came since', async () => {
  mockSource.fetchRecent.mockResolvedValue([pgn(2, '20'), pgn(1, '10')]);
  expect(await updateMyGames(accounts, signal)).toBe(2);
  // Newest last, which is what puts it on top of the Game List
  expect(addedIds()).toEqual(['https://example.org/1', 'https://example.org/2']);

  mockSource.listPeriods.mockResolvedValue([{ id: '2026-12', year: 2026, month: 12 }]);
  mockSource.fetchPeriod.mockResolvedValue([pgn(2, '20'), pgn(3, '30')]);
  expect(await updateMyGames(accounts, signal)).toBe(1);
  expect(mockSource.fetchRecent).toHaveBeenCalledTimes(1);
  expect(mockSource.listPeriods.mock.calls[0][0].since).toBeInstanceOf(Date);
  expect(mockState.recentGames.map((g: any) => g.id)).toEqual([3, 2, 1].map(n => `https://example.org/${n}`));
});

it('keeps the games already shown when there is nothing new', async () => {
  mockSource.fetchRecent.mockResolvedValue([pgn(1, '10')]);
  await updateMyGames(accounts, signal);
  mockSource.listPeriods.mockResolvedValue([]);
  expect(await updateMyGames(accounts, signal)).toBe(0);
  expect(mockState.recentGames).toHaveLength(1);
});

it('starts from the same place after a failure', async () => {
  mockSource.fetchRecent.mockRejectedValue(new Error('offline'));
  await expect(updateMyGames(accounts, signal)).rejects.toThrow('offline');
  expect(mockSettings.has('gamesUpdatedAt')).toBe(false);
  expect(mockState.addUserGames).not.toHaveBeenCalled();
});

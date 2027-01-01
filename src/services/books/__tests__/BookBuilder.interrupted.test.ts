/** Real SQLite files, because what these check is what is left on disk after an interruption. */
import { DatabaseSync } from 'node:sqlite';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  AppState: { currentState: 'background' },
}));

const mockDir = fs.mkdtempSync(path.join(os.tmpdir(), 'books-'));
const mockFile = (uri: string) => path.join(mockDir, uri.split('/').pop()!);
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///documents/',
  getInfoAsync: async (uri: string) => ({ exists: fs.existsSync(mockFile(uri)), size: 1 }),
  deleteAsync: async (uri: string) => fs.rmSync(mockFile(uri), { force: true }),
  makeDirectoryAsync: async () => {},
}));

/** Set to throw from the matching statement on, as if the app had been killed there. */
let mockKillAt: string | null = null;
let mockDead = false;
/** Runs just before the matching statement. */
let mockBefore: { sql: string; run: () => Promise<void> } | null = null;
const mockOpen: DatabaseSync[] = [];
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async (name: string) => {
    const db = new DatabaseSync(path.join(mockDir, name));
    mockOpen.push(db);
    const run = <T>(sql: string, work: () => T): T => {
      if (mockKillAt && sql.includes(mockKillAt)) mockDead = true;
      if (mockDead) throw new Error('killed');
      return work();
    };
    const self = {
      execAsync: async (sql: string) => run(sql, () => db.exec(sql)),
      runAsync: async (sql: string, args: any[] = []) => {
        if (mockBefore && sql.includes(mockBefore.sql)) {
          const { run: first } = mockBefore;
          mockBefore = null;
          await first();
        }
        return run(sql, () => db.prepare(sql).run(...args));
      },
      getAllAsync: async (sql: string, args: any[] = []) => run(sql, () => db.prepare(sql).all(...args)),
      getFirstAsync: async (sql: string, args: any[] = []) => run(sql, () => db.prepare(sql).get(...args) ?? null),
      withTransactionAsync: async (task: () => Promise<void>) => {
        try {
          await self.execAsync('BEGIN');
          await task();
          await self.execAsync('COMMIT');
        } catch (e) {
          await self.execAsync('ROLLBACK');
          throw e;
        }
      },
      closeAsync: async () => run('', () => db.close()),
    };
    return self;
  },
}), { virtual: true });

const mockSettings = new Map<string, any>();
const mockRecords = new Map<string, any>();
jest.mock('@services/database/DatabaseService', () => ({
  DatabaseService: {
    getBookRecords: async () => [...mockRecords.values()],
    addBookRecord: async (r: any) => { mockRecords.set(r.id, r); },
    deleteBookRecord: async (id: string) => { mockRecords.delete(id); },
    saveSetting: async (key: string, value: any) => { mockSettings.set(key, value); },
    getSetting: async (key: string) => mockSettings.get(key) ?? null,
  },
}));

const mockMonths = jest.fn();
const mockGames = jest.fn();
jest.mock('@services/gameSources', () => ({
  getGameSource: () => ({ listPeriods: mockMonths, fetchPeriod: mockGames }),
}));

import { BookBuilder } from '../BookBuilder';
import { BookService } from '../BookService';
import { FetchError, FetchSpec } from '@types';

const SPEC: FetchSpec = {
  accounts: [{ source: 'chesscom', username: 'rival' }],
  speeds: ['blitz'], ratedOnly: false, standardOnly: true,
};
const month = (m: number) => ({ id: `2025-0${m}`, year: 2025, month: m });
const pgn = (moves: string) =>
  `[White "rival"]\n[Black "x"]\n[Date "2025.01.01"]\n[Result "1-0"]\n\n${moves} 1-0`;
const signal = new AbortController().signal;
const noop = () => {};

/** Ends the "process": locks go, and nothing in JS gets to tidy up. */
function restart(): void {
  mockOpen.splice(0).forEach(db => { try { db.close(); } catch { /* already closed */ } });
  mockDead = false;
  mockKillAt = null;
}

function read(fileName: string) {
  const db = new DatabaseSync(path.join(mockDir, fileName));
  const moves = Object.fromEntries((db.prepare(
    'SELECT move, n FROM book_moves'
  ).all() as any[]).map(r => [r.move, r.n]));
  const games = (db.prepare('SELECT COUNT(*) AS n FROM book_games').get() as any).n;
  const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as any[]).map(r => r.name);
  db.close();
  return { moves, games, tables };
}

beforeEach(async () => {
  restart();
  mockSettings.clear();
  mockRecords.clear();
  await BookService.closeAll();
  mockMonths.mockReset().mockResolvedValue([month(1), month(2)]);
  mockGames.mockReset().mockImplementation(async (_s, _a, period) =>
    [pgn(period.month === 2 ? '1. e4 e5' : '1. d4 d5')]);
});
afterAll(() => { restart(); fs.rmSync(mockDir, { recursive: true, force: true }); });

const build = () => BookBuilder.build(SPEC, 'Rival', noop, signal, undefined, 'opponent');

describe('a build that stops halfway', () => {
  it('keeps its finished months after a lost connection, and resumes as the whole book', async () => {
    mockGames.mockImplementationOnce(async () => [pgn('1. e4 e5')])
      .mockRejectedValueOnce(new FetchError('network', 'Could not reach chess.com'));
    await expect(build()).rejects.toThrow('Could not reach');

    const pending = await BookService.getPendingBuild();
    expect(pending?.kind).toBe('opponent');
    mockGames.mockClear();
    const { record } = await BookBuilder.resume(pending!, noop, signal);

    expect(mockGames).toHaveBeenCalledTimes(1);
    expect(read(record.fileName)).toMatchObject({ moves: { e4: 1, e5: 1, d4: 1, d5: 1 }, games: 2 });
    expect(await BookService.getPendingBuild()).toBeNull();
  });

  it('leaves nothing behind when no month was finished', async () => {
    mockMonths.mockRejectedValue(new FetchError('user-not-found', 'That account was not found.'));
    await expect(build()).rejects.toThrow('not found');

    expect(await BookService.getPendingBuild()).toBeNull();
  });

  it('is still whole when the app was killed while compacting', async () => {
    mockKillAt = 'VACUUM';
    await expect(build()).rejects.toThrow('killed');
    restart();
    const pending = (await BookService.getPendingBuild())!;
    // The scratch table can be gone before the compacting that follows it
    const db = new DatabaseSync(path.join(mockDir, pending.fileName));
    db.exec('DROP TABLE staging');
    db.close();

    const { record } = await BookBuilder.resume(pending, noop, signal);

    expect(read(record.fileName)).toMatchObject({ moves: { e4: 1, d4: 1 }, games: 2 });
  });

  it('does not leave the old file behind when another build is started instead', async () => {
    mockGames.mockResolvedValueOnce([pgn('1. e4 e5')]).mockRejectedValueOnce(new Error('offline'));
    await expect(build()).rejects.toThrow('offline');
    const old = (await BookService.getPendingBuild())!.fileName;

    await build();

    expect(fs.existsSync(path.join(mockDir, old))).toBe(false);
  });
});

describe('a refresh that is killed', () => {
  const built = async () => {
    mockMonths.mockResolvedValueOnce([month(1)]);
    return (await build()).record;
  };

  it.each([
    ['in the next month', 'fetch'],
    ['while counting positions', 'ON CONFLICT (fen, move)'],
    ['after counting them', 'DROP TABLE staging'],
  ])('%s has its finished month counted once by the next one', async (_when, at) => {
    const record = await built();
    let killed = false;
    mockMonths.mockResolvedValue([month(1), month(2), month(3)]);
    mockGames.mockImplementation(async (_s, _a, period) => {
      if (at === 'fetch' && period.month === 2 && !killed) killed = mockDead = true;
      return [pgn(period.month === 3 ? '1. c4 c5' : '1. e4 e5')];
    });
    if (at !== 'fetch') mockKillAt = at;
    await expect(BookBuilder.refresh(record, noop, signal)).rejects.toThrow('killed');
    restart();
    await BookService.closeAll();

    await BookBuilder.refresh(record, noop, signal);

    expect(read(record.fileName)).toEqual({
      moves: { d4: 1, d5: 1, e4: 1, e5: 1, c4: 1, c5: 1 }, games: 3, tables: ['book_meta', 'book_games', 'book_moves'],
    });
    expect(mockRecords.get(record.id).gameCount).toBe(3);
  });
});

it('lets the board read a book while it is being refreshed', async () => {
  const { record } = await build();
  mockMonths.mockResolvedValue([month(1), month(2), month(3)]);
  mockGames.mockResolvedValue([pgn('1. c4 c5')]);
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
  const board = async () =>
    (await BookService.getMoveCandidates(start, 4, true, record.id)).map(c => c.move).sort();
  let during: string[] = [];
  // In the merge's transaction, with its changes already written
  mockBefore = { sql: 'DELETE FROM book_meta', run: async () => { during = await board(); } };

  await BookBuilder.refresh(record, noop, signal);

  expect(during).toEqual(['d4', 'e4']);
  expect(await board()).toEqual(['c4', 'd4', 'e4']);
});

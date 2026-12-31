import { DatabaseService } from '@services/database/DatabaseService';
import { LineExtractor } from '@services/training/LineExtractor';
import type { Repertoire } from '@types';
import { STARTER_IDS } from '../starterIds';
import { buildStarterRepertoires, installStarterRepertoires } from '../starterRepertoires';

jest.mock('@services/database/DatabaseService', () => ({
  DatabaseService: { getSetting: jest.fn(), saveSetting: jest.fn(), addRepertoire: jest.fn() },
}));
const db = DatabaseService as jest.Mocked<typeof DatabaseService>;
const own = { id: 'mine', color: 'white' } as Repertoire;

beforeEach(() => {
  jest.resetAllMocks();
});

it('has something to drill in every chapter but the introduction', async () => {
  const [white, black] = await buildStarterRepertoires();
  expect([white.color, black.color]).toEqual(['white', 'black']);
  expect([white.chapters.length, black.chapters.length]).toEqual([11, 8]);

  const readingOnly = [white, black].flatMap(repertoire => repertoire.chapters
    .filter(chapter => LineExtractor.fromChapter(chapter, repertoire.id, repertoire.color).length === 0)
    .map(chapter => chapter.name));
  expect(readingOnly).toEqual(['General Introduction']);
});

it('installs both, active, and remembers it', async () => {
  const added = await installStarterRepertoires([]);
  expect(added.map(r => r.id)).toEqual([STARTER_IDS.white, STARTER_IDS.black]);
  expect(added.some(r => r.inactive)).toBe(false);
  expect(db.addRepertoire).toHaveBeenCalledTimes(2);
  expect(db.saveSetting).toHaveBeenCalledWith('starterInstalled', true);
});

it('does not bring back a deleted one', async () => {
  db.getSetting.mockResolvedValue(true);
  expect(await installStarterRepertoires([])).toEqual([]);
  expect(db.addRepertoire).not.toHaveBeenCalled();
});

it('arrives inactive beside repertoires the user already has', async () => {
  expect((await installStarterRepertoires([own])).every(r => r.inactive)).toBe(true);
});

it('finishes at the next start after a failure', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  db.addRepertoire.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('disk full'));
  const first = await installStarterRepertoires([]);
  expect(first.map(r => r.id)).toEqual([STARTER_IDS.white]);
  expect(db.saveSetting).not.toHaveBeenCalled();

  const second = await installStarterRepertoires(first);
  expect(second.map(r => r.id)).toEqual([STARTER_IDS.black]);
  expect(second[0].inactive).toBeUndefined();
});

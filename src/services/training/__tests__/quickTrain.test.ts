import { LineStats, Repertoire } from '@types';
import { rankQuickTrainOptions } from '../quickTrain';

const now = new Date('2026-01-10T12:00:00Z');
const day = 86_400_000;

const repertoire = (id: string, extra: Partial<Repertoire> = {}): Repertoire => ({
  id,
  name: id,
  color: 'white',
  openingType: 'e4',
  eco: 'C00',
  chapters: [{ id: `${id}-c1` } as Repertoire['chapters'][number]],
  createdAt: now,
  updatedAt: now,
  ...extra,
});

const stat = (repertoireId: string, lineId: string, overrides: Partial<LineStats> = {}): LineStats => ({
  lineId,
  repertoireId,
  chapterId: `${repertoireId}-c1`,
  easeFactor: 2.5,
  interval: 1,
  repetitions: 1,
  nextReviewDate: new Date(now.getTime() + day),
  totalDrills: 4,
  correctCount: 4,
  mistakeCount: 0,
  ...overrides,
});

describe('rankQuickTrainOptions', () => {
  it('leaves inactive repertoires out', () => {
    const options = rankQuickTrainOptions(
      [repertoire('a'), repertoire('b', { inactive: true })],
      [],
      now
    );
    expect(options.map(o => o.repertoire.id)).toEqual(['a']);
  });

  it('puts the repertoire with the most due and struggling lines first', () => {
    const lineStats = [
      stat('a', 'a1', { nextReviewDate: new Date(now.getTime() - day) }),
      stat('b', 'b1', { nextReviewDate: new Date(now.getTime() - day) }),
      stat('b', 'b2', { nextReviewDate: new Date(now.getTime() - day), mistakeCount: 3 }),
    ];
    const options = rankQuickTrainOptions([repertoire('a'), repertoire('b')], lineStats, now);
    expect(options[0]).toMatchObject({ due: 2, struggling: 1 });
    expect(options[0].repertoire.id).toBe('b');
  });

  it('ranks never-drilled material above one that is up to date', () => {
    const options = rankQuickTrainOptions(
      [repertoire('done'), repertoire('fresh')],
      [stat('done', 'd1')],
      now
    );
    expect(options.map(o => o.repertoire.id)).toEqual(['fresh', 'done']);
    expect(options[0].untouched).toBe(true);
  });

  it('skips repertoires with no chapters', () => {
    expect(rankQuickTrainOptions([repertoire('empty', { chapters: [] })], [], now)).toEqual([]);
  });
});

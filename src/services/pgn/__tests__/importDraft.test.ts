import { buildChapters } from '../buildChapters';
import { PGNService } from '../PGNService';
import { addChapters, mergeSelected, moveChapter, suggestColor, DraftChapter } from '../importDraft';
import { LineExtractor } from '@services/training/LineExtractor';
import type { Chapter } from '@types';

const draft = async (name: string, moves: string): Promise<DraftChapter> => {
  const { chapters: [chapter] } = await buildChapters(
    PGNService.parseMultipleGames(`[ChapterName "${name}"]\n\n${moves} *`), 'white'
  );
  return { ...chapter, key: name };
};

const linesOf = (chapter: Pick<Chapter, 'moveTree' | 'lines'>) =>
  LineExtractor.fromChapter({ ...chapter, id: 'c' } as any, 'r', 'white')
    .map(line => line.moves.map(m => m.san).join(' '));

const saved = (chapter: DraftChapter, id: string): Chapter => ({
  ...chapter, id, pgn: '', order: 0, createdAt: new Date(0), updatedAt: new Date(0),
});

describe('merging chapters', () => {
  it('keeps both chapters lines, dropping one the other carries further', async () => {
    const chapters = [
      await draft('A', '1. e4 e5 {kept}'),
      await draft('B', '1. e4 e5 2. Nf3'),
      await draft('C', '1. e4 c5'),
    ];
    const [merged, ...rest] = mergeSelected(chapters, new Set(['A', 'B', 'C']));

    expect(rest).toHaveLength(0);
    expect(merged.name).toBe('A');
    expect(linesOf(merged)).toEqual(['e4 e5 Nf3', 'e4 c5']);
    expect(merged.moveTree.rootMoves[0].children[0].comment).toBe('kept');
  });

  it('leaves a chapter starting elsewhere on its own', async () => {
    const { chapters: [endgame] } = await buildChapters(PGNService.parseMultipleGames(
      '[ChapterName "E"]\n[SetUp "1"]\n[FEN "8/8/8/4k3/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 *'
    ), 'white');
    const chapters = [await draft('A', '1. d4'), { ...endgame, key: 'E' }];

    expect(mergeSelected(chapters, new Set(['A', 'E']))).toHaveLength(2);
  });

  it('moves a chapter up or down', async () => {
    const chapters = [await draft('A', '1. d4'), await draft('B', '1. e4')];

    expect(moveChapter(chapters, 'B', -1).map(c => c.name)).toEqual(['B', 'A']);
    expect(moveChapter(chapters, 'A', -1)).toBe(chapters);
  });
});

describe('addChapters', () => {
  it('folds a same-named chapter into the existing one, keeping its id', async () => {
    const existing = [saved(await draft('Main', '1. e4 e5'), 'old')];
    const result = addChapters(
      existing, [await draft('Main', '1. e4 c5'), await draft('New', '1. d4')], () => 'fresh'
    );

    expect(result.map(c => [c.id, c.name, c.order])).toEqual([['old', 'Main', 0], ['fresh', 'New', 1]]);
    expect(linesOf(result[0])).toEqual(['e4 e5', 'e4 c5']);
  });

  it('keeps drilling every branch of a chapter that had no saved lines', async () => {
    const old = saved(await draft('Main', '1. e4 e5 (1... c5)'), 'old');
    delete old.lines;
    const [result] = addChapters([old], [await draft('Main', '1. d4')], () => 'x');

    expect(linesOf(result)).toEqual(['e4 e5', 'e4 c5', 'd4']);
  });
});

describe('suggestColor', () => {
  const replies = ['e5', 'c5', 'e6', 'c6', 'd5', 'd6', 'g6', 'Nf6', 'Nc6', 'b6', 'a6'];

  it('names the side that answers many moves with one', async () => {
    const moves = '1. e4 e5 ' + replies.slice(1).map(r => `(1... ${r} 2. d4)`).join(' ') + ' 2. Nf3';
    const chapters = await Promise.all([draft('A', moves)]);
    const branchy = replies.slice(0, 10).map((reply, i) => draft(`${i}`, `1. e4 ${reply} (1... a5) 2. d4`));

    expect(suggestColor([...chapters, ...await Promise.all(branchy)])).toBe('white');
  });

  it('says nothing about a short file', async () => {
    expect(suggestColor([await draft('A', '1. e4 e5 (1... c5) 2. Nf3')])).toBeUndefined();
  });
});

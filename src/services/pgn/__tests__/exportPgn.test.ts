import { repertoireToPgn } from '../exportPgn';
import { buildChapters } from '../buildChapters';
import { PGNService } from '../PGNService';
import type { Chapter } from '@types';

const chaptersOf = async (pgn: string): Promise<Chapter[]> =>
  (await buildChapters(PGNService.parseMultipleGames(pgn), 'white')).chapters.map((chapter, order) => ({
    ...chapter, id: `${order}`, pgn: '', order, createdAt: new Date(0), updatedAt: new Date(0),
  }));

const exported = async (pgn: string) =>
  repertoireToPgn({ name: 'My "best" lines', color: 'white', chapters: await chaptersOf(pgn) });

const movetext = (pgn: string) => pgn.split('\n\n').slice(1).join('\n\n').trim();

const trees = (chapters: Chapter[]) => chapters.map(chapter => {
  // Ids follow the order of reading, which is not part of what is exported
  const strip = (nodes: any[]): any[] => nodes.map(({ id: _id, children, ...rest }) => ({
    ...rest, children: strip(children),
  }));
  return [chapter.name, chapter.moveTree.rootComment, chapter.moveTree.startFen, strip(chapter.moveTree.rootMoves)];
});

describe('repertoireToPgn', () => {
  it('writes variations right after the move they replace', async () => {
    const pgn = await exported('[ChapterName "A"]\n\n1. e4 (1. d4 d5 (1... Nf6 2. c4)) 1... e5 {ok} 2. Nf3 Nc6 *');
    expect(movetext(pgn)).toBe('1. e4 (1. d4 d5 (1... Nf6 2. c4)) 1... e5 {ok} 2. Nf3 Nc6 *');
  });

  it('keeps headers readable', async () => {
    const pgn = await exported('[ChapterName "A"]\n\n1. e4 *');
    expect(pgn).toContain(`[Event "My 'best' lines"]`);
    expect(pgn).toContain('[ChapterName "A"]');
    expect(pgn).toContain('[Orientation "white"]');
  });

  it('reads back as the same chapters', async () => {
    const original = await chaptersOf([
      '[ChapterName "Open games"]\n\n{Intro} 1. e4 $1 {[%csl Gd4,Re5][%cal Gg1f3,Bf1c4] Space\n\nand time} '
        + 'e5 (1... c5 $5 {[%eval 0.35] [%clk 1:02:03]} 2. Nf3 (2. c3 d5) 2... d6) 2. Nf3 {[%eval #-3]} Nc6 *',
      '[ChapterName "Endgame"]\n[SetUp "1"]\n[FEN "8/8/8/4k3/8/8/4P3/4K3 b - - 0 40"]\n\n40... Kd4 (40... Ke4) 41. Kd2 *',
    ].join('\n\n'));
    const pgn = repertoireToPgn({ name: 'R', color: 'white', chapters: original });

    expect(trees(await chaptersOf(pgn))).toEqual(trees(original));
  });

  it('does not let a brace end a comment early', async () => {
    const chapters = await chaptersOf('[ChapterName "A"]\n\n1. e4 {x} e5 *');
    chapters[0].moveTree.rootMoves[0].comment = 'a } b { c';
    const pgn = repertoireToPgn({ name: 'R', color: 'white', chapters });

    expect((await chaptersOf(pgn))[0].moveTree.rootMoves[0].comment).toBe('a ) b ( c');
  });
});

import { buildChapters as build, BuiltChapter } from '../buildChapters';
import { PGNService } from '../PGNService';
import { LineExtractor } from '@services/training/LineExtractor';
import type { RepertoireColor } from '@types';

const parse = (...games: [string, string, string?][]) =>
  PGNService.parseMultipleGames(games.map(([chapter, moves, fen]) =>
    `[ChapterName "${chapter}"]\n${fen ? `[SetUp "1"]\n[FEN "${fen}"]\n` : ''}\n${moves} *`
  ).join('\n\n'));

const buildChapters = async (...args: Parameters<typeof build>) => (await build(...args)).chapters;

const linesOf = (chapter: BuiltChapter, color: RepertoireColor = 'white') =>
  LineExtractor.fromChapter({ ...chapter, id: 'c' } as any, 'r', color)
    .map(line => line.moves.map(m => m.san).join(' '));

/** A book chapter: many branches in one game. White is the repertoire side. */
const BOOK = `1. e4 e5 (1... c5 2. Nf3 d6 (2... Nc6 3. Bb5) 3. d4) (1... e6 2. d4)
  2. Nf3 (2. f4 exf4) (2. Bc4 Nf6) 2... Nc6 (2... d6 3. d4) (2... Nf6 3. Nxe5) 3. Bb5 a6
  (3... Nf6 4. O-O) (3... f5 4. Nc3) (3... Bc5 4. c3) (3... d6 4. d4) (3... Nd4 4. Nxd4) 4. Ba4`;

describe('buildChapters', () => {
  it('drills every reply but one own move, in the order the book prints them', async () => {
    const [chapter] = await buildChapters(parse(['Spanish', BOOK]), 'white');

    expect(linesOf(chapter)).toEqual([
      'e4 c5 Nf3 Nc6 Bb5',
      'e4 c5 Nf3 d6 d4',
      'e4 e6 d4',
      'e4 e5 Nf3 d6 d4',
      'e4 e5 Nf3 Nf6 Nxe5',
      'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O',
      'e4 e5 Nf3 Nc6 Bb5 f5 Nc3',
      'e4 e5 Nf3 Nc6 Bb5 Bc5 c3',
      'e4 e5 Nf3 Nc6 Bb5 d6 d4',
      'e4 e5 Nf3 Nc6 Bb5 Nd4 Nxd4',
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4',
    ]);
  });

  it('marks the line of first moves as the main one, wherever the book prints its end', async () => {
    const [chapter] = await buildChapters(parse(['Spanish', BOOK]), 'white');
    const lines = LineExtractor.fromChapter({ ...chapter, id: 'c' } as any, 'r', 'white');
    expect(lines.filter(line => line.isMainLine).map(line => line.moves.map(m => m.san).join(' ')))
      .toEqual(['e4 e5 Nf3 Nc6 Bb5 a6 Ba4']);
  });

  it('takes a course game to be one line, its variations being notes', async () => {
    const games = parse(
      ['A', '1. e4 e5 (1... c5 2. Nf3) 2. Nf3 Nc6 3. Bb5'],
      ['A', '1. e4 e5 2. Nf3 Nc6 3. Bc4 (3. d4) 3... Bc5'],
      ...Array.from({ length: 50 }, () => ['A', '1. e4 c6 2. d4'] as [string, string]),
    );
    const [chapter] = await buildChapters(games, 'white');

    expect(linesOf(chapter)).toEqual(['e4 e5 Nf3 Nc6 Bb5', 'e4 e5 Nf3 Nc6 Bc4 Bc5', 'e4 c6 d4']);
  });

  it('offers the other moves given at a position as alternatives', async () => {
    const games = parse(['A', '1. e4 e5 2. Nf3 (2. Bc4) (2. Qh5 $2) 2... Nc6']);
    const [chapter] = await buildChapters(games, 'white');
    const [line] = LineExtractor.fromChapter({ ...chapter, id: 'c' } as any, 'r', 'white');

    expect(line.moves[2].alternatives).toEqual(['Bc4']);
  });

  it('drops a line that a later game carries further', async () => {
    const games = parse(['A', '1. e4 e5'], ['A', '1. e4 e5 2. Nf3']);
    const [chapter] = await buildChapters(games, 'white');

    expect(linesOf(chapter)).toEqual(['e4 e5 Nf3']);
  });

  it('joins a game that starts mid-line to the moves leading there', async () => {
    const afterE4E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const games = parse(['B', '2. Nf3 Nc6', afterE4E5], ['A', '1. e4 e5']);
    const chapters = await buildChapters(games, 'white');

    expect(chapters.map(c => [c.name, linesOf(c)])).toEqual([
      ['B', ['e4 e5 Nf3 Nc6']],
      ['A', ['e4 e5']],
    ]);
  });

  it('keeps a position nothing leads to as a chapter of its own', async () => {
    const endgame = '8/8/8/4k3/8/8/4P3/4K3 w - - 0 1';
    const [chapter] = await buildChapters(parse(['Pawn', '1. e4 Kd4', endgame]), 'white');

    expect(chapter.moveTree.startFen).toBe(endgame);
    expect(linesOf(chapter)).toEqual(['e4 Kd4']);
  });

  it('keeps model games and introductions for reading, models last', async () => {
    const games = parse(['Introduction', '1. e4 e5'], ['Model Games', '1. d4 d5'], ['A', '1. c4 e5']);
    const chapters = await buildChapters(games, 'white');

    expect(chapters.map(c => [c.name, c.lines.length]))
      .toEqual([['Introduction', 0], ['A', 1], ['Model Games', 0]]);
  });

  it('recognises a model game by its own headers', async () => {
    const games = PGNService.parseMultipleGames(
      ['[ChapterName "A"]', '[Event "Model Game 1"]', '', '1. e4 e5 *', '', '[ChapterName "A"]', '', '1. c4 *']
        .join('\n')
    );
    const [chapter] = await buildChapters(games, 'white');

    expect(linesOf(chapter)).toEqual(['c4']);
  });

  it('reports progress in moves, part-way through a single large game', async () => {
    const long = Array(150).fill('Nf3 Nf6 Ng1 Ng8').join(' ');
    const seen: [number, number][] = [];
    await buildChapters(parse(['Long', long]), 'white', async (done, total) => {
      seen.push([done, total]);
    });
    expect(seen).toEqual([[250, 600], [500, 600], [600, 600]]);
  });

  it('stops when a checkpoint refuses', async () => {
    const games = parse(...Array.from({ length: 30 }, () => ['A', '1. e4 e5'] as [string, string]));
    await expect(buildChapters(games, 'white', async () => { throw new Error('cancelled'); }))
      .rejects.toThrow('cancelled');
  });
});

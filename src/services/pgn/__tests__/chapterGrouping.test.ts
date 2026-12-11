import { groupByAuthor, groupByOpening, describeChapter, countLines } from '../chapterGrouping';
import { PGNService } from '../PGNService';
import { openingOf } from '@services/openings/openingNames';

const game = (headers: Record<string, string>, moves = '1. e4 e5') => {
  const [parsed] = PGNService.parseMultipleGames(
    `${Object.entries(headers).map(([k, v]) => `[${k} "${v}"]`).join('\n')}\n\n${moves} *`
  );
  return parsed;
};

const names = (games: ReturnType<typeof game>[]) =>
  groupByAuthor(games)?.chapters.map(c => `${c.name}:${c.games.length}`);

const BRANCHY = '1. e4 (1. d4) (1. c4) (1. Nf3) (1. b3) (1. g3) (1. f4) (1. Nc3) 1... e5';

describe('groupByAuthor', () => {
  it('uses ChapterName when every game has one', () => {
    expect(names([game({ ChapterName: 'A' }), game({ ChapterName: 'B' })])).toEqual(['A:1', 'B:1']);
  });

  it('finds a header whose values repeat over neighbouring games', () => {
    const games = ['A', 'A', 'A', 'B', 'B', 'B'].map((white, i) =>
      game({ Event: '?', White: white, Black: `line ${i}` }));
    expect(names(games)).toEqual(['A:3', 'B:3']);
  });

  it('finds it in Event when the player headers hold line names', () => {
    const games = ['A', 'A', 'A', 'B', 'B', 'B'].map((event, i) =>
      game({ Event: event, White: `line ${i}` }));
    expect(names(games)).toEqual(['A:3', 'B:3']);
  });

  it('keeps an unlabelled game with the chapter around it', () => {
    const games = ['?', 'A', 'A', 'A', 'A', '?', 'B', 'B', 'B', 'B', 'B', 'B', 'B', 'B', 'B', 'B', 'B', 'B', 'B', 'B']
      .map(white => game({ White: white }));
    expect(names(games)).toEqual(['A:6', 'B:14']);
  });

  it('accepts chapters that mostly hold one or two games', () => {
    const games = ['Chapter 1', 'Chapter 1', 'Chapter 2', 'Chapter 3', 'Chapter 3']
      .map(white => game({ White: white }));
    expect(names(games)).toEqual(['Chapter 1:2', 'Chapter 2:1', 'Chapter 3:2']);
  });

  it('ignores a header whose values are scattered', () => {
    const games = ['A', 'B', 'A', 'B', 'A', 'B'].map(white => game({ White: white }));
    expect(names(games)).toBeUndefined();
  });

  it('keeps a single game as its own chapter', () => {
    expect(names([game({}, '1. e4 e5')])).toEqual(['Game 1:1']);
  });

  it('makes each of a few large games a chapter', () => {
    const games = [game({ White: 'x', Black: 'y' }, BRANCHY), game({ White: '?' }, BRANCHY)];
    expect(names(games)).toEqual(['x - y:1', 'Game 2:1']);
    expect(countLines(games[0].moves)).toBe(8);
  });
});

describe('openings', () => {
  const opening = (moves: string) => openingOf(PGNService.toMoveTree(game({}, moves)));

  it('names a tree by what most of its lines reach', () => {
    expect(opening('1. e4 e6 2. d4 d5 3. Nc3 Bb4').slice(0, 2)).toEqual(['French Defense', 'Winawer Variation']);
  });

  it('falls back to the level the lines have in common', () => {
    expect(opening('1. e4 e6 2. d4 d5 3. Nc3 (3. Nd2 c5) 3... Bb4')).toEqual(['French Defense']);
  });

  it('groups games by opening, collecting small leftovers', () => {
    const french = Array.from({ length: 20 }, () => game({}, '1. e4 e6 2. d4 d5 3. e5 c5'));
    const odd = [game({}, '1. b3 e5'), game({}, '1. g3 e5')];
    const { chapters } = groupByOpening([...french, ...odd], g => openingOf(PGNService.toMoveTree(g)));
    expect(chapters.map(c => [c.name, c.games.length])).toEqual([
      ['French Defense, Advance Variation', 20],
      ['Other lines', 2],
    ]);
  });

  it('describes only chapters named by a bare number', () => {
    const found = ['French Defense', 'Winawer Variation'];
    expect(describeChapter('Chapter 5', found)).toBe('Chapter 5 · Winawer Variation');
    expect(describeChapter('Chapter ch12', found)).toBe('Chapter ch12 · Winawer Variation');
    expect(describeChapter('Winawer: 7.Qg4', found)).toBe('Winawer: 7.Qg4');
    expect(describeChapter('Chapter 5', [])).toBe('Chapter 5');
  });
});

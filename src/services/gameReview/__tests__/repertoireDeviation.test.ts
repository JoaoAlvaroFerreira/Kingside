import { buildRepertoireIndex, checkGame } from '../repertoireDeviation';
import { findHighlights, updateRecords } from '../highlights';
import { creditRows, dueRows, groupMisses, playerColor, toUserGame, checkGames } from '../recentGames';
import { GameReviewService } from '../GameReviewService';
import { createTestRepertoire, createTestRepertoireWithVariations } from './testHelpers';

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('@services/database/DatabaseService', () => ({ DatabaseService: {} }));

const QGD = ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5'];

const check = (moves: string[], lines: string[][] = [QGD], color: 'white' | 'black' = 'white') =>
  checkGame(moves, color, buildRepertoireIndex([createTestRepertoireWithVariations('r', color, lines)], color));

const outcome = (moves: string[], lines: string[][] = [QGD], color: 'white' | 'black' = 'white') =>
  check(moves, lines, color).outcome;

describe('checkGame', () => {
  it('reports the move the player forgot, with the right one', () => {
    expect(outcome(['d4', 'd5', 'c4', 'e6', 'Nf3'])).toMatchObject({
      kind: 'missed', ply: 4, played: 'Nf3', expected: ['Nc3'],
    });
  });

  it('follows the repertoire through a different move order', () => {
    expect(outcome(['c4', 'e6', 'd4', 'd5', 'Nc3'], [QGD, ['c4', 'e6', 'd4']]).kind).toBe('followed');
  });

  it('does not flag a move that transposes into a prepared position', () => {
    // 3.Nf3 before 3.Nc3 reaches the prepared position two moves later
    const line = [...QGD.slice(0, 6), 'Nf3', 'Be7'];
    expect(outcome(['d4', 'd5', 'c4', 'e6', 'Nf3', 'Nf6', 'Nc3', 'Be7'], [line]).kind).toBe('followed');
  });

  it('keeps checking after an opponent surprise that transposes back', () => {
    // 1...e6 is unprepared, 2...d5 returns to the line, then 3.Nf3 is forgotten
    expect(outcome(['d4', 'e6', 'c4', 'd5', 'Nf3'])).toMatchObject({ kind: 'missed', ply: 4 });
  });

  it('calls an unanswered opponent move a gap', () => {
    expect(outcome(['d4', 'd5', 'c4', 'c6', 'Nf3'])).toMatchObject({ kind: 'gap', ply: 3, played: 'c6' });
  });

  it('does not blame the player once the line has ended', () => {
    expect(outcome([...QGD, 'Be7', 'e3']).kind).toBe('prep-ended');
  });

  it('counts a game that ends inside the preparation as followed', () => {
    expect(outcome(['d4', 'd5', 'c4']).kind).toBe('followed');
  });

  it('treats another first move as another opening', () => {
    expect(outcome(['e4', 'e5']).kind).toBe('not-covered');
  });

  it('works for black', () => {
    expect(outcome(['d4', 'd5', 'c4', 'c6'], [QGD.slice(0, 4)], 'black')).toMatchObject({
      kind: 'missed', played: 'c6', expected: ['e6'],
    });
  });
});

describe('recent games', () => {
  const pgn = (id: string, moves: string) =>
    `[Site "https://lichess.org/${id}"]\n[White "Me"]\n[Black "Them"]\n[UTCDate "2026.12.01"]\n\n${moves} *`;
  const accounts = { lichess: 'me' };
  const repertoires = [createTestRepertoire('r', 'white', [QGD])];

  it('finds the player whatever the capitals', () => {
    const game = toUserGame(pgn('a', '1. d4'));
    expect(game.id).toBe('https://lichess.org/a');
    expect(playerColor(game, accounts)).toBe('white');
  });

  it('groups the same miss and makes its lines due', () => {
    const games = ['a', 'b'].map(id => toUserGame(pgn(id, '1. d4 d5 2. Nf3')));
    const [miss, ...rest] = groupMisses(checkGames(games, accounts, repertoires));
    expect(rest).toHaveLength(0);
    expect(miss.games).toHaveLength(2);

    const now = new Date();
    const rows = dueRows(miss.outcome.lines, [], now);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ lineId: miss.outcome.lines[0].id, nextReviewDate: now, mistakeCount: 1 });
  });
});

describe('engine review at the end of a line', () => {
  it('is not a deviation', () => {
    const map = GameReviewService.buildRepertoirePositionMap(
      [createTestRepertoire('r', 'white', [['e4', 'e5']])], 'white'
    );
    const match = GameReviewService.checkRepertoireMatchFEN(
      'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'Nf3', 2, false, 'white', map
    );
    expect(match.deviationType).toBe('coverage-gap');
    expect(GameReviewService.isDeviation(match)).toBe(false);
  });
});

describe('what went right', () => {
  const pgn = (id: string, day: string, moves: string) => toUserGame(
    `[Site "https://lichess.org/${id}"]\n[White "Me"]\n[Black "Them"]\n[ECO "D30"]\n[UTCDate "2026.12.${day}"]\n[UTCTime "10:00:00"]\n\n${moves} *`
  );
  const repertoires = [createTestRepertoire('r', 'white', [QGD])];
  const checkAll = (...games: ReturnType<typeof pgn>[]) => checkGames(games, { lichess: 'me' }, repertoires);
  const whole = '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3';

  it('counts only the player\'s own prepared moves', () => {
    expect(check([...QGD, 'Be7', 'e3']).bookMoves).toBe(4);
    expect(check(['d4', 'd5', 'c4', 'e6', 'Nf3']).bookMoves).toBe(2);
    expect(check(['d4', 'd5', 'c4', 'c6']).bookMoves).toBe(2);
    expect(check(['e4', 'e5']).bookMoves).toBe(0);
  });

  const stats = (line: any, nextReviewDate: Date, lastReviewDate?: Date) => ({
    lineId: line.id, repertoireId: 'r', chapterId: line.chapterId, easeFactor: 2.5, interval: 1,
    repetitions: 1, totalDrills: 1, correctCount: 1, mistakeCount: 0, nextReviewDate, lastReviewDate,
  });
  const now = new Date('2026-12-27T00:00:00Z');

  it('credits a due line played to its end, once', () => {
    const checked = checkAll(pgn('b', '21', whole), pgn('a', '20', whole));
    const [line] = checked[0].finished;
    const rows = creditRows(checked, [stats(line, new Date('2026-12-15'))], now);
    expect(rows).toHaveLength(1);
    expect(rows[0].repetitions).toBe(2);
    expect(rows[0].nextReviewDate.getTime()).toBeGreaterThan(now.getTime());
  });

  it('gives no credit for part of a line, a line not due, or a game older than the last drill', () => {
    expect(checkAll(pgn('a', '20', '1. d4 d5 2. c4 e6'))[0].finished).toHaveLength(0);
    const checked = checkAll(pgn('a', '20', whole));
    const [line] = checked[0].finished;
    expect(creditRows(checked, [stats(line, new Date('2027-01-15'))], now)).toHaveLength(0);
    expect(creditRows(checked, [stats(line, new Date('2026-12-22'), new Date('2026-12-21'))], now)).toHaveLength(0);
    expect(creditRows(checked, [], now)).toHaveLength(0);
  });

  it('praises a personal best, but not the first game in an opening', () => {
    const first = checkAll(pgn('a', '20', '1. d4 d5 2. c4 c6'));
    const records = updateRecords({}, first);
    expect(findHighlights(first, records)).toHaveLength(0);

    const later = checkAll(pgn('b', '21', whole));
    const updated = updateRecords(records, later);
    expect(findHighlights(later, updated)).toMatchObject([{ kind: 'record', bookMoves: 4, opening: "Queen's Gambit Declined" }]);
    // Checking the same games again keeps it
    expect(updateRecords(updated, later)).toEqual(updated);
  });

  it('notices a move remembered after being missed, not the other way round', () => {
    const missed = pgn('a', '20', '1. d4 d5 2. c4 e6 3. Nf3');
    const right = pgn('b', '21', '1. d4 d5 2. c4 e6 3. Nc3');
    expect(findHighlights(checkAll(right, missed), {})).toMatchObject([
      { kind: 'remembered', san: 'Nc3', ply: 4, missedOn: '2026.12.20' },
    ]);
    expect(findHighlights(checkAll(missed, right), {})).toHaveLength(0);
  });
});

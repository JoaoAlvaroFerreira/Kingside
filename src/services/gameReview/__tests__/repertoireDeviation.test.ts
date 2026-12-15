import { buildRepertoireIndex, findGameOutcome } from '../repertoireDeviation';
import { dueRows, groupMisses, playerColor, toUserGame, checkGames } from '../recentGames';
import { GameReviewService } from '../GameReviewService';
import { createTestRepertoire, createTestRepertoireWithVariations } from './testHelpers';

jest.mock('@services/database/DatabaseService', () => ({ DatabaseService: {} }));

const QGD = ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5'];

const outcome = (moves: string[], lines: string[][] = [QGD], color: 'white' | 'black' = 'white') =>
  findGameOutcome(moves, color, buildRepertoireIndex([createTestRepertoireWithVariations('r', color, lines)], color));

describe('findGameOutcome', () => {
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

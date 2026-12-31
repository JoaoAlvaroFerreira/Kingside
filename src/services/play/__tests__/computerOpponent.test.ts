const mockPredict = jest.fn();
jest.mock('react-native', () => ({ NativeModules: { Maia: { predict: (r: string) => mockPredict(r), stop: jest.fn() } } }));
const mockCandidates = jest.fn();
jest.mock('@services/books/gameCandidates', () => ({ gameCandidates: (...a: unknown[]) => mockCandidates(...a) }));

import { chooseComputerMove } from '@services/play/computerOpponent';
import { gameResult } from '@services/play/gameResult';
import { maiaMove } from '@services/play/maia';
import { pickWeighted } from '@services/play/pickWeighted';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

beforeEach(() => jest.resetAllMocks());

describe('pickWeighted', () => {
  const options = [{ move: 'a', weight: 3 }, { move: 'b', weight: 1 }];

  it('gives each move its share', () => {
    expect(pickWeighted(options, () => 0)).toBe('a');
    expect(pickWeighted(options, () => 0.74)).toBe('a');
    expect(pickWeighted(options, () => 0.76)).toBe('b');
  });

  it('never picks a move far rarer than the favourite', () => {
    const withBlunder = [{ move: 'a', weight: 60 }, { move: 'b', weight: 7 }, { move: 'blunder', weight: 5 }];
    expect(pickWeighted(withBlunder, () => 0.999)).toBe('b');
  });
});

describe('maiaMove', () => {
  it('sends the rating, the legal moves and at most the last 8 positions', async () => {
    mockPredict.mockResolvedValue('e2e4 1');
    await maiaMove([...Array(10).fill('older'), START], 1900);
    const [elo, moves, ...fens] = mockPredict.mock.calls[0][0].split(';');
    expect(elo).toBe('1900 1900');
    expect(moves.split(' ')).toHaveLength(20);
    expect(fens).toHaveLength(8);
    expect(fens[7]).toBe(START);
  });

  it('turns the answer back into SAN, castling and promotion included', async () => {
    mockPredict.mockResolvedValue('e1g1 1');
    await expect(maiaMove(['4k3/8/8/8/8/8/8/4K2R w K - 0 1'], 1500)).resolves.toBe('O-O');
    mockPredict.mockResolvedValue('a7a8n 1');
    await expect(maiaMove(['8/P6k/8/8/8/8/8/K7 w - - 0 1'], 1500)).resolves.toBe('a8=N');
  });

  it('fails rather than inventing a move', async () => {
    mockPredict.mockResolvedValue('');
    await expect(maiaMove([START], 1500)).rejects.toThrow();
  });
});

describe('chooseComputerMove', () => {
  it('follows master games while they know the position', async () => {
    mockCandidates.mockResolvedValue([{ move: 'd4', count: 5 }]);
    await expect(chooseComputerMove([START], { elo: 1500, followMasters: true }))
      .resolves.toEqual({ san: 'd4', source: 'masters' });
    expect(mockPredict).not.toHaveBeenCalled();
  });

  it('does not copy a move played in a single master game', async () => {
    mockCandidates.mockResolvedValue([{ move: 'g4', count: 1 }]);
    mockPredict.mockResolvedValue('e2e4 1');
    await expect(chooseComputerMove([START], { elo: 1500, followMasters: true }))
      .resolves.toEqual({ san: 'e4', source: 'maia' });
  });

  it('asks Maia once they do not, ignoring moves that are not legal here', async () => {
    mockCandidates.mockResolvedValue([{ move: 'Qh5', count: 5 }]);
    mockPredict.mockResolvedValue('e2e4 1');
    await expect(chooseComputerMove([START], { elo: 1500, followMasters: true }))
      .resolves.toEqual({ san: 'e4', source: 'maia' });
  });

  it('leaves master games alone when told to', async () => {
    mockPredict.mockResolvedValue('e2e4 1');
    await chooseComputerMove([START], { elo: 1500, followMasters: false });
    expect(mockCandidates).not.toHaveBeenCalled();
  });
});

describe('gameResult', () => {
  it('names mate, repetition and an unfinished game', () => {
    expect(gameResult(START, ['f3', 'e5', 'g4', 'Qh4#'])).toEqual({ text: 'Checkmate. Black wins', score: '0-1' });
    const shuffle = ['Nf3', 'Nf6', 'Ng1', 'Ng8'];
    expect(gameResult(START, [...shuffle, ...shuffle])).toEqual({ text: 'Draw by repetition', score: '1/2-1/2' });
    expect(gameResult(START, shuffle)).toBeNull();
  });
});

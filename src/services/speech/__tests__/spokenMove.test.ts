import { Chess } from 'chess.js';
import { matchSpokenMove, spokenMove } from '../spokenMove';
import { MIC_TEST_FEN, MIC_TEST_MOVES } from '../micTest';

describe('spokenMove', () => {
  it.each([
    ['Nf3', 'knight F3'],
    ['exd5', 'E takes D5'],
    ['Nxe5', 'knight takes E5'],
    ['Nbd7', 'knight B D7'],
    ['R1e2', 'rook 1 E2'],
    ['O-O', 'castles kingside'],
    ['O-O-O+', 'castles queenside check'],
    ['e8=Q', 'E8 promotes to queen'],
    ['dxe8=N#', 'D takes E8 promotes to knight checkmate'],
    ['Bxf7+', 'bishop takes F7 check'],
    ['a4!?', 'A4'],
  ])('%s', (san, spoken) => expect(spokenMove(san)).toBe(spoken));
});

describe('matchSpokenMove', () => {
  const start = new Chess().moves();
  const understood = (heard: string, legal: string[]) => {
    const { moves, guessed } = matchSpokenMove([heard], legal);
    return moves.length === 1 && !guessed ? moves[0] : { moves, guessed };
  };

  it.each([
    ['knight f3', 'Nf3'],
    ['night F 3', 'Nf3'],
    ['Knight to f3.', 'Nf3'],
    ['Nf3', 'Nf3'],
    ['e4', 'e4'],
    ['E for', 'e4'],
    ['he four', 'e4'],
    ['before', 'b4'],
    ['a 3', 'a3'],
    ['84', 'a4'],
  ])('start position: "%s"', (heard, san) => expect(understood(heard, start)).toBe(san));

  it.each([
    ['e takes d5', ['exd5', 'cxd5', 'e5'], 'exd5'],
    ['knight takes e5 check', ['Nxe5+', 'Nd4'], 'Nxe5+'],
    ['knight b d7', ['Nbd7', 'Nfd7'], 'Nbd7'],
    ['knight b to d7', ['Nbd7', 'Nfd7'], 'Nbd7'],
    ['bishop c to', ['Bc2', 'Bc3'], 'Bc2'],
    ['rook one e two', ['R1e2', 'R3e2'], 'R1e2'],
    ['castles king side', ['O-O', 'O-O-O', 'Kd1'], 'O-O'],
    ['castle long', ['O-O', 'O-O-O+'], 'O-O-O+'],
    ['castle', ['O-O', 'Kf1'], 'O-O'],
    ['e8 promotes to a queen', ['e8=Q', 'e8=R', 'e8=B', 'e8=N'], 'e8=Q'],
    ['e8 knight', ['e8=Q', 'e8=N'], 'e8=N'],
  ])('"%s"', (heard, legal, san) => expect(understood(heard, legal)).toBe(san));

  it('asks which one when the move is not fully named', () => {
    expect(matchSpokenMove(['knight d7'], ['Nbd7', 'Nfd7']).moves).toEqual(['Nbd7', 'Nfd7']);
    expect(matchSpokenMove(['castle'], ['O-O', 'O-O-O']).moves).toEqual(['O-O', 'O-O-O']);
    expect(matchSpokenMove(['e8'], ['e8=Q', 'e8=N']).moves).toHaveLength(2);
  });

  it('takes a later alternative that is a legal move over a first one that is not', () => {
    expect(matchSpokenMove(['knight s3', 'knight f3'], start)).toEqual({ moves: ['Nf3'], guessed: false });
  });

  it('guesses a rhyming letter only when one legal move fits', () => {
    expect(matchSpokenMove(['bishop d5'], ['Bb5', 'Nf3'])).toEqual({ moves: ['Bb5'], guessed: true });
    expect(matchSpokenMove(['bishop g2'], ['Bd2', 'Be2']).moves).toHaveLength(2);
  });

  it('understands nothing in talk that is not a move', () => {
    expect(matchSpokenMove(['what was that', ''], start)).toEqual({ moves: [], guessed: false });
    expect(matchSpokenMove(['knight f6'], start).moves).toEqual([]);
  });

  it('understands every move of a position from its own spoken form', () => {
    const legal = new Chess(MIC_TEST_FEN).moves();
    for (const san of legal) {
      expect(matchSpokenMove([spokenMove(san)], legal)).toEqual({ moves: [san], guessed: false });
    }
  });

  it('asks only for legal moves in the microphone test', () => {
    expect(new Chess(MIC_TEST_FEN).moves()).toEqual(expect.arrayContaining(MIC_TEST_MOVES));
  });
});

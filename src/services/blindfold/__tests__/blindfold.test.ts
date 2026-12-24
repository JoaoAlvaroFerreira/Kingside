import { Chess } from 'chess.js';
import { Line } from '@types';
import { announceDrillPosition, moveText } from '../announcement';
import { readLines, ReadingPlace } from '../readLines';

function lineOf(sans: string[], user: 'w' | 'b', startFen?: string, comments: Record<string, string> = {}): Line {
  const chess = new Chess(startFen);
  const moves = sans.map(san => {
    const preFen = chess.fen();
    const { color } = chess.move(san);
    return {
      san, preFen, fen: chess.fen(), isUserMove: color === user, isBlack: color === 'b',
      moveNumber: Number(preFen.split(' ')[5]), nodeId: preFen, comment: comments[san],
    };
  });
  return { id: sans.join(' '), repertoireId: 'r', chapterId: 'c', moves, depth: sans.length, isMainLine: true, branchPoint: null };
}

describe('moveText', () => {
  it('numbers moves, starting with Black too', () => {
    const { moves } = lineOf(['e4', 'c5', 'Nf3'], 'w');
    expect(moveText(moves)).toBe('1. e4 c5 2. Nf3');
    expect(moveText(moves.slice(1))).toBe('1... c5 2. Nf3');
  });
});

describe('announceDrillPosition', () => {
  const sicilian = lineOf(['e4', 'c5', 'Nf3', 'd6', 'd4'], 'w');

  it('never says the move being asked for', () => {
    expect(announceDrillPosition(sicilian, 0, null).text).toBe('Starting position');
    expect(announceDrillPosition(sicilian, 1, null).speech).toBe('E4, C5');
  });

  it('says only the reply when the user followed the line here', () => {
    expect(announceDrillPosition(sicilian, 2, sicilian.moves[2].fen))
      .toEqual({ text: '2... d6', speech: 'D6' });
  });

  it('says the whole way when another line was being drilled', () => {
    const french = lineOf(['e4', 'e6', 'd4', 'd5', 'Nc3'], 'w');
    expect(announceDrillPosition(french, 1, sicilian.moves[2].fen).text).toBe('1. e4 e6');
    // Width-first: the other line goes on from the position just reached
    expect(announceDrillPosition(french, 1, sicilian.moves[0].fen).text).toBe('1... e6');
  });

  it('says when a line starts somewhere else', () => {
    const late = lineOf(['Nf3', 'd6'], 'w', sicilian.moves[1].fen);
    const { text, speech } = announceDrillPosition(late, 0, null);
    expect(text).toContain('later position');
    expect(speech).toBe('');
  });
});

describe('readLines', () => {
  const lines = [lineOf(['e4', 'e5'], 'w', undefined, { e4: 'Best by test, 1.Nf3 is next.' }), lineOf(['d4'], 'w')];
  const read = async (readComments: boolean, stopAfter = Infinity, start: ReadingPlace = { line: 0, moves: 0 }) => {
    const said: string[] = [];
    const places: ReadingPlace[] = [];
    const finished = await readLines(lines, start, {
      say: async text => { said.push(text); },
      wait: async () => {},
      onPlace: place => places.push(place),
      settings: () => ({ readComments, pauseMs: 0 }),
      isCancelled: () => said.length >= stopAfter,
    });
    return { said, places, finished };
  };

  it('reads moves and comments of every line', async () => {
    const { said, places, finished } = await read(true);
    expect(said).toEqual(['E4', 'Best by test, knight F3 is next.', 'E5', 'D4']);
    expect(places).toEqual([{ line: 0, moves: 1 }, { line: 0, moves: 2 }, { line: 1, moves: 1 }]);
    expect(finished).toBe(true);
  });

  it('leaves comments out', async () => {
    expect((await read(false)).said).toEqual(['E4', 'E5', 'D4']);
  });

  it('stops, and carries on from where it stopped', async () => {
    const { places, finished } = await read(false, 1);
    expect(finished).toBe(false);
    expect((await read(false, Infinity, places[0])).said).toEqual(['E5', 'D4']);
  });
});

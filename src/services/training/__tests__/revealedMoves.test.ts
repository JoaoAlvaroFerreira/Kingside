import { LineExtractor } from '../LineExtractor';
import { TrainingService } from '../TrainingService';
import { Line, TrainingSession } from '@types';

const line = (sans: string[], userFirst: boolean): Line => ({
  moves: sans.map((san, i) => ({ san, isUserMove: (i % 2 === 0) === userFirst })),
} as unknown as Line);

const shown = (l: Line, answered: number) => LineExtractor.revealedMoves(l, answered).map(m => m.san);

describe('revealedMoves', () => {
  it('stops before the first unanswered move', () => {
    const white = line(['e4', 'e5', 'Nf3', 'Nc6'], true);
    expect(shown(white, 0)).toEqual([]);
    expect(shown(white, 1)).toEqual(['e4', 'e5']);
    expect(shown(white, 2)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });

  it('shows the move black has to answer', () => {
    expect(shown(line(['e4', 'e5'], false), 0)).toEqual(['e4']);
  });
});

describe('promotion in a drill', () => {
  const session = () => ({
    currentLineIndex: 0,
    currentMoveIndex: 0,
    totalMistakes: 0,
    lines: [{
      id: 'l',
      moves: [{ san: 'a8=N', preFen: '7k/P7/8/8/8/8/8/K7 w - - 0 1', fen: '', isUserMove: true, nodeId: 'n' }],
    }],
  } as unknown as TrainingSession);

  it('accepts the piece the line asks for', () => {
    expect(TrainingService.processUserMove(session(), 'a7', 'a8', 'n').isCorrect).toBe(true);
  });

  it('rejects another piece', () => {
    expect(TrainingService.processUserMove(session(), 'a7', 'a8', 'q').isCorrect).toBe(false);
  });
});

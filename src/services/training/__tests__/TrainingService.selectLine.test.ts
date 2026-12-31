import { Chess } from 'chess.js';
import { TrainingService } from '../TrainingService';
import { Line, LineMove, LineStats, LineOrder, TrainingSession } from '@types';
import { createTestRepertoire } from '../../gameReview/__tests__/testHelpers';

/** A White line, with real positions, so moves go through processUserMove as on the board. */
function whiteLine(id: string, sans: string[]): Line {
  const chess = new Chess();
  const moves: LineMove[] = sans.map((san, i) => {
    const preFen = chess.fen();
    chess.move(san);
    return {
      san, preFen, fen: chess.fen(), isUserMove: i % 2 === 0, nodeId: `${id}-${i}`,
      moveNumber: Math.floor(i / 2) + 1, isBlack: i % 2 === 1,
    };
  });
  return { id, repertoireId: 'rep', chapterId: 'ch', moves, depth: moves.length, isMainLine: false, branchPoint: null };
}

function makeSession(order: LineOrder): TrainingSession {
  const lines = [
    whiteLine('french', ['e4', 'e6', 'd4', 'd5']),
    whiteLine('sicilian', ['e4', 'c5', 'Nf3', 'd6']),
    whiteLine('caro', ['e4', 'c6', 'Nc3', 'd5']),
  ];
  return {
    id: 's', repertoireId: 'rep', chapterIds: [], color: 'white', order, guidance: 'none', maxDepth: null,
    lines, holdbackLines: [], totalLineCount: lines.length,
    currentLineIndex: 0, currentMoveIndex: 0, currentDepth: 0,
    lineProgress: {}, linesCompleted: 0, completedLineIds: [], lineMistakes: {},
    awaitingRating: false, isComplete: false, startedAt: new Date(),
  } as TrainingSession;
}

const current = (s: TrainingSession) => s.lines[s.currentLineIndex].id;

function answer(session: TrainingSession) {
  const { fen, expectedMove } = TrainingService.getCurrentPosition(session)!;
  const { from, to } = new Chess(fen).move(expectedMove);
  expect(TrainingService.processUserMove(session, from, to).isCorrect).toBe(true);
  return TrainingService.advanceToNextPosition(session);
}

/** Plays until a line is finished and moves past it, as the screen does. */
function finishALine(session: TrainingSession, stats: LineStats[] = []) {
  while (answer(session)) { /* next move */ }
  return TrainingService.completeLineAndAdvance(session, stats);
}

describe.each<LineOrder>(['depth-first', 'width-first', 'random'])('picking a finished line (%s)', order => {
  it('starts it over from its first move and stays on it to the end', () => {
    const session = makeSession(order);
    finishALine(session);
    const finished = session.completedLineIds[0];

    TrainingService.selectLine(session, session.lines.findIndex(l => l.id === finished));
    expect(TrainingService.getCurrentPosition(session)).toEqual({ fen: new Chess().fen(), expectedMove: 'e4' });

    expect(answer(session)).toBe(true);
    expect(current(session)).toBe(finished);
    expect(new Chess(TrainingService.getCurrentPosition(session)!.fen).turn()).toBe('w');

    expect(answer(session)).toBe(false);
    expect(session.awaitingRating).toBe(true);
  });
});

describe('after a line picked out of order', () => {
  it('goes back for the lines that were skipped', () => {
    const session = makeSession('depth-first');
    TrainingService.selectLine(session, 2);
    expect(finishALine(session).hasMore).toBe(true);
    expect(current(session)).toBe('french');
    expect(finishALine(session).hasMore).toBe(true);
    expect(current(session)).toBe('sicilian');
    expect(finishALine(session).hasMore).toBe(false);
  });

  it('does not credit a second pass, but does record a failure', () => {
    const session = makeSession('depth-first');
    const first = finishALine(session).updatedStats;

    TrainingService.selectLine(session, 0);
    expect(finishALine(session, [first]).updatedStats).toBe(first);

    TrainingService.selectLine(session, 0);
    session.lineMistakes = { french: 2 };
    const failed = finishALine(session, [first]).updatedStats;
    expect(failed.mistakeCount).toBe(2);
    expect(failed.repetitions).toBe(0);
  });
});

describe('training new lines', () => {
  it('carries on with the lines never drilled, in order', () => {
    const repertoire = createTestRepertoire('French', 'white', [
      ['e4', 'e6', 'd4', 'd5'], ['e4', 'c5', 'Nf3', 'd6'], ['e4', 'c6', 'Nc3', 'd5'],
    ]);
    const config = { repertoireId: repertoire.id, order: 'depth-first', guidance: 'none' } as const;
    const all = TrainingService.startSession({ ...config, selection: { kind: 'all' } }, repertoire, []);
    const { updatedStats } = finishALine(all);
    // Made due by a game review, so it has a row, but it was never drilled
    const reviewed = { ...updatedStats, lineId: all.lines[1].id, totalDrills: 0 };

    const session = TrainingService.startSession(
      { ...config, selection: { kind: 'new' } }, repertoire, [updatedStats, reviewed]
    );
    expect(session.lines.map(l => l.id)).toEqual(all.lines.slice(1).map(l => l.id));
  });
});

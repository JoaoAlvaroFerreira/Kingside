import { Chess } from 'chess.js';

/** How the game ended, or null while it is still going. Needs the moves to see repetition. */
export function gameResult(startFen: string, moves: string[]): string | null {
  const chess = new Chess(startFen);
  for (const san of moves) chess.move(san);
  if (chess.isCheckmate()) return `Checkmate. ${chess.turn() === 'w' ? 'Black' : 'White'} wins`;
  if (chess.isStalemate()) return 'Draw by stalemate';
  if (chess.isInsufficientMaterial()) return 'Draw: not enough pieces to mate';
  if (chess.isThreefoldRepetition()) return 'Draw by repetition';
  if (chess.isDraw()) return 'Draw by the fifty-move rule';
  return null;
}

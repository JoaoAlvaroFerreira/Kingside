import { Chess } from 'chess.js';

export interface GameResult { text: string; score: '1-0' | '0-1' | '1/2-1/2' }

/** How the game ended, or null while it is still going. Needs the moves to see repetition. */
export function gameResult(startFen: string, moves: string[]): GameResult | null {
  const chess = new Chess(startFen);
  for (const san of moves) chess.move(san);
  if (chess.isCheckmate()) {
    return chess.turn() === 'w'
      ? { text: 'Checkmate. Black wins', score: '0-1' }
      : { text: 'Checkmate. White wins', score: '1-0' };
  }
  const draw = (text: string): GameResult => ({ text, score: '1/2-1/2' });
  if (chess.isStalemate()) return draw('Draw by stalemate');
  if (chess.isInsufficientMaterial()) return draw('Draw: not enough pieces to mate');
  if (chess.isThreefoldRepetition()) return draw('Draw by repetition');
  if (chess.isDraw()) return draw('Draw by the fifty-move rule');
  return null;
}

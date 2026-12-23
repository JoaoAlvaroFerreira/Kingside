import { DatabaseService, MoveCandidate } from '@services/database/DatabaseService';
import { HeroColor } from '@types';
import { BookService } from './BookService';

/**
 * Does the player being prepared against have a move here?
 *
 * Their book holds both of their colours, so without this the arrows alternate every ply
 * between what they open with as White and what they answer as Black — preparation for two
 * different opponents at once. With no colour chosen every ply is theirs, as before.
 */
export function opponentMovesHere(fen: string, opponentColor?: HeroColor): boolean {
  return !opponentColor || fen.split(' ')[1] === opponentColor;
}

/**
 * Moves the game sources play from this position.
 *
 * Imported opening books count as master games: both answer "what gets played here across
 * a body of games", so their counts sum rather than competing for the four arrow slots. A
 * book usually dwarfs the local master DB in volume, but arrow weight is relative to the
 * strongest candidate here, so a large book raises the ceiling instead of drowning it.
 */
export async function gameCandidates(
  source: 'user' | 'master' | 'opponent',
  fen: string,
  playerMovesOnly: boolean,
  opponentBookId?: string,
  opponentColor?: HeroColor
): Promise<MoveCandidate[]> {
  // Preparation reads one book and only that player's own choices: what their opponents
  // replied is not what you are preparing against, and the global toggle is about the
  // Master source, not this.
  if (source === 'opponent') {
    if (!opponentBookId) return [];
    if (!opponentMovesHere(fen, opponentColor)) return [];
    const book = await BookService.getMoveCandidates(fen, 4, true, opponentBookId);
    return book.map(c => ({ move: c.move, count: c.heroCount }));
  }

  const local = await DatabaseService.getGameMoveCandidates(source, fen);
  if (source !== 'master') return local;

  const book = await BookService.getMoveCandidates(fen, 4, playerMovesOnly);
  if (book.length === 0) return playerMovesOnly ? [] : local;

  const merged = new Map<string, MoveCandidate>();
  // With playerMovesOnly the local master games have no player to filter on, so they are
  // left out rather than blended back in under a filter they cannot honour.
  if (!playerMovesOnly) {
    for (const candidate of local) merged.set(candidate.move, { ...candidate });
  }
  for (const candidate of book) {
    const count = playerMovesOnly ? candidate.heroCount : candidate.count;
    const existing = merged.get(candidate.move);
    if (existing) existing.count += count;
    else merged.set(candidate.move, { move: candidate.move, count });
  }

  return Array.from(merged.values()).sort((a, b) => b.count - a.count).slice(0, 4);
}

import { DatabaseService } from '@services/database/DatabaseService';
import { OpeningClassifier } from '@services/openings/OpeningClassifier';
import { buildChapters } from '@services/pgn/buildChapters';
import { addChapters } from '@services/pgn/importDraft';
import { PGNService } from '@services/pgn/PGNService';
import { splitByOrientation } from '@services/pgn/splitByOrientation';
import type { Repertoire, RepertoireColor } from '@types';
import { isStarterRepertoire, STARTER_IDS } from './starterIds';

const NAMES: Record<RepertoireColor, string> = {
  white: 'Starter Repertoire: Queen\'s Gambit',
  black: 'Starter Repertoire: French and Queen\'s Gambit Declined',
};
const INSTALLED_KEY = 'starterInstalled';

/** `active: false` keeps them out of what counts as "in book" until the user turns them on. */
export async function buildStarterRepertoires(active = true): Promise<Repertoire[]> {
  // Loaded only here: the text is needed once per install
  const { STARTER_PGN } = require('./starterPgn') as typeof import('./starterPgn'); // eslint-disable-line @typescript-eslint/no-var-requires
  const games = splitByOrientation(PGNService.parsePgn(STARTER_PGN).games, 'white');
  const now = new Date();

  const build = async (color: RepertoireColor): Promise<Repertoire> => {
    const id = STARTER_IDS[color];
    const { chapters } = await buildChapters(games[color], color);
    const { openingType, eco } = OpeningClassifier.classifyRepertoire(
      games[color],
      game => PGNService.toUserGame(game as any).moves,
      game => PGNService.getECO(game as any),
    );
    let next = 0;
    return {
      id,
      name: NAMES[color],
      color,
      openingType,
      eco,
      chapters: addChapters([], chapters, () => `${id}-${next++}`),
      ...(!active && { inactive: true }),
      createdAt: now,
      updatedAt: now,
    };
  };
  return [await build('white'), await build('black')];
}

/**
 * Gives an install the starter repertoires, once: after that a deleted one stays deleted.
 * Returns what was added. A failure only means trying again at the next start.
 */
export async function installStarterRepertoires(existing: Repertoire[]): Promise<Repertoire[]> {
  const added: Repertoire[] = [];
  try {
    if (await DatabaseService.getSetting<boolean>(INSTALLED_KEY)) return added;
    const hasOwn = existing.some(repertoire => !isStarterRepertoire(repertoire));
    for (const repertoire of await buildStarterRepertoires(!hasOwn)) {
      if (existing.some(({ id }) => id === repertoire.id)) continue;
      await DatabaseService.addRepertoire(repertoire);
      added.push(repertoire);
    }
    await DatabaseService.saveSetting(INSTALLED_KEY, true);
  } catch (error) {
    console.error('Starter repertoires could not be added:', error);
  }
  return added;
}

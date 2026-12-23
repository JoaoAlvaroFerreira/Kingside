import { isRepertoireActive, LineStats, Repertoire } from '@types';

/** Mistake rate at or above which a line is reported as one you are struggling with. */
export const WEAK_LINE_THRESHOLD = 0.3;

export interface QuickTrainOption {
  repertoire: Repertoire;
  due: number;
  struggling: number;
  /** Nothing has ever been drilled here, so everything in it is new material. */
  untouched: boolean;
}

/**
 * The active repertoires, the one with the most waiting for you first.
 *
 * Counted from line stats alone: extracting every line of every repertoire just to rank a
 * menu would walk thousands of move trees. A repertoire with no stats has nothing overdue
 * to show, but it is new material, so it ranks ahead of one that is fully up to date.
 */
export function rankQuickTrainOptions(
  repertoires: Repertoire[],
  lineStats: LineStats[],
  now: Date
): QuickTrainOption[] {
  const statsByRepertoire = new Map<string, LineStats[]>();
  for (const stat of lineStats) {
    const list = statsByRepertoire.get(stat.repertoireId);
    if (list) list.push(stat);
    else statsByRepertoire.set(stat.repertoireId, [stat]);
  }

  return repertoires
    .filter(r => isRepertoireActive(r) && r.chapters.length > 0)
    .map(repertoire => {
      const stats = statsByRepertoire.get(repertoire.id) ?? [];
      return {
        repertoire,
        due: stats.filter(s => new Date(s.nextReviewDate) <= now).length,
        struggling: stats.filter(
          s => s.totalDrills > 0 && s.mistakeCount / s.totalDrills >= WEAK_LINE_THRESHOLD
        ).length,
        untouched: stats.length === 0,
      };
    })
    .sort((a, b) => priority(b) - priority(a));
}

// Sorting is stable, so ties keep the order the repertoires were added in
function priority({ due, struggling, untouched }: QuickTrainOption): number {
  return due + struggling + (untouched ? 0.5 : 0);
}

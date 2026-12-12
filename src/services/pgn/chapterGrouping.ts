/**
 * Sorts a repertoire file's games into chapters, preferring whatever the author did:
 * a ChapterName header, a header that behaves like a chapter label, or one game per
 * chapter. Opening names are the last resort.
 */

export interface GroupableGame {
  headers: Record<string, string>;
  moves: any[];
}

export interface ChapterGroup<T> {
  name: string;
  games: T[];
}

export interface Grouping<T> {
  source: 'header' | 'each-game' | 'openings';
  chapters: ChapterGroup<T>[];
}

const NOT_CHAPTER_HEADERS = new Set([
  'Result', 'Date', 'UTCDate', 'UTCTime', 'Time', 'EventDate', 'Round', 'FEN', 'SetUp',
  'ECO', 'WhiteElo', 'BlackElo', 'PlyCount', 'Variant', 'Orientation', 'TimeControl',
  'Termination', 'Annotator',
]);

const MAX_CHAPTERS = 150;
/** Share of games a header must label to be the chapter header. */
const MIN_LABELLED = 0.9;
/** Runs of equal values per distinct value; 1 means every chapter is contiguous. */
const MAX_RUNS_PER_CHAPTER = 1.3;
/** Games per chapter that make a header convincing, and the least that is accepted. */
const CLEAR_REPEAT = 3;
const LOOSE_REPEAT = 1.1;
/** A loose match with this many chapters this small is noise, not chaptering. */
const NOISY_CHAPTERS = 60;
const NOISY_LINES = 10;
/** A few games this large are chapters themselves. */
const LARGE_FILE_GAMES = 80;
const LARGE_GAME_LINES = 8;
const MAX_OPENING_LINES = 250;
const MIN_OPENING_LINES = 15;

const label = (value: string | undefined): string => {
  const trimmed = value?.trim() ?? '';
  return trimmed === '?' || trimmed === '*' ? '' : trimmed;
};

export function countLines(moves: any[]): number {
  if (!moves?.length) return 0;
  let lines = 1;
  for (const move of moves) {
    for (const variation of move.variations ?? []) lines += countLines(variation);
  }
  return lines;
}

/** Every move in the text, sidelines included. */
export function countMoves(moves: any[]): number {
  let total = 0;
  for (const move of moves ?? []) {
    total++;
    for (const variation of move.variations ?? []) total += countMoves(variation);
  }
  return total;
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Chapters in order of first appearance. An unlabelled game stays with its neighbour. */
function groupBy<T extends GroupableGame>(games: T[], key: string): ChapterGroup<T>[] {
  const chapters = new Map<string, T[]>();
  let current = label(games.find(game => label(game.headers[key]))?.headers[key]);
  for (const game of games) {
    current = label(game.headers[key]) || current;
    const group = chapters.get(current);
    if (group) group.push(game);
    else chapters.set(current, [game]);
  }
  return [...chapters].map(([name, grouped]) => ({ name, games: grouped }));
}

function findChapterHeader<T extends GroupableGame>(games: T[], minRepeat: number): string | null {
  const loose = minRepeat < CLEAR_REPEAT;
  const candidates: { key: string; distinct: number }[] = [];

  for (const key of new Set(games.flatMap(game => Object.keys(game.headers)))) {
    if (NOT_CHAPTER_HEADERS.has(key)) continue;
    const values = games.map(game => label(game.headers[key])).filter(Boolean);
    const distinct = new Set(values).size;
    if (values.length < MIN_LABELLED * games.length) continue;
    if (distinct < 2 || distinct > MAX_CHAPTERS || values.length / distinct < minRepeat) continue;
    const runs = values.filter((value, i) => value !== values[i - 1]).length;
    if (runs > MAX_RUNS_PER_CHAPTER * distinct) continue;
    if (loose && distinct > NOISY_CHAPTERS) {
      const sizes = groupBy(games, key)
        .map(chapter => chapter.games.reduce((sum, game) => sum + countLines(game.moves), 0));
      if (median(sizes) < NOISY_LINES) continue;
    }
    candidates.push({ key, distinct });
  }

  // Convincing headers: take the finest. Doubtful ones: take the most conservative.
  candidates.sort((a, b) => (loose ? a.distinct - b.distinct : b.distinct - a.distinct));
  return candidates[0]?.key ?? null;
}

/** Chapters the author made, or null when the file carries none. */
export function groupByAuthor<T extends GroupableGame>(games: T[]): Grouping<T> | null {
  if (games.every(game => label(game.headers.ChapterName))) {
    return { source: 'header', chapters: groupBy(games, 'ChapterName') };
  }

  const header = findChapterHeader(games, CLEAR_REPEAT) ?? findChapterHeader(games, LOOSE_REPEAT);
  if (header) return { source: 'header', chapters: groupBy(games, header) };

  if (games.length === 1 || (games.length <= LARGE_FILE_GAMES
    && median(games.map(game => countLines(game.moves))) >= LARGE_GAME_LINES)) {
    return {
      source: 'each-game',
      chapters: games.map((game, i) => ({
        name: [game.headers.White, game.headers.Black].map(label).filter(Boolean).join(' - ')
          || `Game ${i + 1}`,
        games: [game],
      })),
    };
  }

  return null;
}

/**
 * Chapters from the opening each game reaches. A group too large for one chapter splits
 * on the next level of the name; small leftovers are collected under their parent.
 */
export function groupByOpening<T extends GroupableGame>(
  games: T[],
  openingFor: (game: T) => string[],
): Grouping<T> {
  type Item = { game: T; path: string[]; lines: number };
  const items: Item[] = games.map(game => ({ game, path: openingFor(game), lines: countLines(game.moves) }));
  const size = (group: Item[]) => group.reduce((sum, item) => sum + item.lines, 0);
  const chapters = new Map<string, T[]>();

  const add = (path: string[], group: Item[]) => {
    const name = path.slice(-2).join(', ') || 'Other lines';
    chapters.set(name, [...(chapters.get(name) ?? []), ...group.map(item => item.game)]);
  };

  const split = (group: Item[], depth: number) => {
    const byPath = new Map<string, Item[]>();
    for (const item of group) {
      const key = item.path.slice(0, depth).join('|');
      byPath.set(key, [...(byPath.get(key) ?? []), item]);
    }
    const small: Item[] = [];
    for (const members of byPath.values()) {
      if (size(members) > MAX_OPENING_LINES && members.some(item => item.path.length > depth)) {
        split(members, depth + 1);
      } else if (size(members) < MIN_OPENING_LINES) {
        small.push(...members);
      } else {
        add(members[0].path.slice(0, depth), members);
      }
    }
    if (small.length === 0) return;
    // Leftovers may come from different openings; only claim a parent they all share
    const parent = small[0].path.slice(0, depth - 1)
      .filter((level, i) => small.every(item => item.path[i] === level));
    add(parent.length > 0 ? [...parent, 'other'] : [], small);
  };

  split(items, 2);
  return {
    source: 'openings',
    chapters: [...chapters].map(([name, grouped]) => ({ name, games: grouped })),
  };
}

const BARE_NUMBER = /^(chapter|ch\.?)\s*-?\s*(ch)?\d+$/i;

/** "Chapter 5" says nothing in a list, so add the opening it covers. */
export function describeChapter(name: string, opening: string[]): string {
  if (!BARE_NUMBER.test(name) || opening.length === 0) return name;
  const detail = opening.length > 1 ? opening.slice(1).join(', ') : opening[0];
  return `${name} · ${detail}`;
}

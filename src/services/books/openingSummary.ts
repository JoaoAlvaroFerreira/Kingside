/** What an opponent plays, from the ECO codes of the games stored in their profile. */

import { ecoFamily } from '@services/openings/ecoFamilies';

/** Games sharing a colour, a first move and an ECO code. Wins are the opponent's. */
export interface OpeningCount {
  isWhite: number;
  firstMove: string;
  eco: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
}

export interface OpeningRow {
  name: string;
  /** Most played first. */
  codes: string[];
  games: number;
  /** Their share of the points, 0-1; null when no result is known. */
  score: number | null;
}

export interface OpeningSection {
  games: number;
  score: number | null;
  openings: OpeningRow[];
}

export interface OpeningSummary {
  white: OpeningSection;
  /** How often they start with each first move, most played first. */
  firstMoves: { move: string; games: number }[];
  blackVsE4: OpeningSection;
  blackVsD4: OpeningSection;
  blackVsOther: OpeningSection;
}

const UNNAMED = 'No opening recorded';

/** One statement, so summarising thousands of games replays none of them. */
export function openingCountsQuery(names: string[]): { sql: string; params: string[] } {
  const list = names.map(() => '?').join(',');
  return {
    sql: `
      SELECT isWhite, firstMove, eco, COUNT(*) AS games,
        SUM(result = CASE isWhite WHEN 1 THEN '1-0' ELSE '0-1' END) AS wins,
        SUM(result = '1/2-1/2') AS draws,
        SUM(result = CASE isWhite WHEN 1 THEN '0-1' ELSE '1-0' END) AS losses
      FROM (
        SELECT LOWER(TRIM(white)) IN (${list}) AS isWhite,
          SUBSTR(moves, 1, INSTR(moves || ' ', ' ') - 1) AS firstMove,
          UPPER(SUBSTR(COALESCE(eco, ''), 1, 3)) AS eco,
          result
        FROM book_games
        WHERE moves <> '' AND (LOWER(TRIM(white)) IN (${list}) OR LOWER(TRIM(black)) IN (${list}))
      )
      GROUP BY isWhite, firstMove, eco`,
    params: [...names, ...names, ...names],
  };
}

function scoreOf(counts: OpeningCount[]): number | null {
  const sum = (pick: (c: OpeningCount) => number) => counts.reduce((total, c) => total + pick(c), 0);
  const known = sum(c => c.wins + c.draws + c.losses);
  return known === 0 ? null : sum(c => c.wins + c.draws / 2) / known;
}

const gamesOf = (counts: OpeningCount[]) => counts.reduce((total, c) => total + c.games, 0);

function groupBy(counts: OpeningCount[], key: (c: OpeningCount) => string): [string, OpeningCount[]][] {
  const groups = new Map<string, OpeningCount[]>();
  for (const count of counts) {
    const group = groups.get(key(count));
    if (group) group.push(count);
    else groups.set(key(count), [count]);
  }
  return [...groups].sort((a, b) => gamesOf(b[1]) - gamesOf(a[1]));
}

function toSection(counts: OpeningCount[]): OpeningSection {
  return {
    games: gamesOf(counts),
    score: scoreOf(counts),
    openings: groupBy(counts, c => ecoFamily(c.eco) ?? UNNAMED).map(([name, group]) => ({
      name,
      codes: groupBy(group, c => c.eco).map(([eco]) => eco).filter(eco => ecoFamily(eco)),
      games: gamesOf(group),
      score: scoreOf(group),
    })),
  };
}

export function summarizeOpenings(counts: OpeningCount[]): OpeningSummary {
  const white = counts.filter(c => c.isWhite);
  const black = counts.filter(c => !c.isWhite);
  return {
    white: toSection(white),
    firstMoves: groupBy(white, c => c.firstMove).map(([move, group]) => ({ move, games: gamesOf(group) })),
    blackVsE4: toSection(black.filter(c => c.firstMove === 'e4')),
    blackVsD4: toSection(black.filter(c => c.firstMove === 'd4')),
    blackVsOther: toSection(black.filter(c => c.firstMove !== 'e4' && c.firstMove !== 'd4')),
  };
}

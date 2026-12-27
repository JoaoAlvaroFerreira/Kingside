import { DatabaseSync } from 'node:sqlite';
import { OpeningCount, openingCountsQuery, summarizeOpenings } from '../openingSummary';

const GAMES: [string, string, string, string, string][] = [
  ['Neo', 'A', '1-0', 'B12', 'e4 c6 d4 d5 e5'],
  [' neo ', 'B', '0-1', 'B13', 'e4 c6 d4 d5 exd5'],
  ['neo', 'B', '1/2-1/2', 'B12', 'e4 c6'],
  ['neo', 'C', '1-0', 'D30', 'd4 d5 c4 e6'],
  ['C', 'NeoTwo', '0-1', 'C50', 'e4 e5 Nf3 Nc6 Bc4'],
  ['C', 'Neo', '1-0', '', 'd4'],
  ['C', 'Neo', '*', 'A04', 'Nf3 d5'],
  ['C', 'D', '1-0', 'A04', 'Nf3 d5'],
  ['Neo', 'D', '1-0', 'A00', ''],
];

function counts(names: string[]): OpeningCount[] {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE book_games (white TEXT, black TEXT, result TEXT, eco TEXT, moves TEXT)');
  const insert = db.prepare('INSERT INTO book_games VALUES (?,?,?,?,?)');
  GAMES.forEach(game => insert.run(...game));
  const { sql, params } = openingCountsQuery(names);
  return db.prepare(sql).all(...params) as unknown as OpeningCount[];
}

describe('opponent opening summary', () => {
  const summary = summarizeOpenings(counts(['neo', 'neotwo']));

  it('groups their White games by opening, most played first', () => {
    expect(summary.white.games).toBe(4);
    expect(summary.white.openings).toEqual([
      { name: 'Caro-Kann Defense', codes: ['B12', 'B13'], games: 3, score: 0.5 },
      { name: "Queen's Gambit Declined", codes: ['D30'], games: 1, score: 1 },
    ]);
    expect(summary.firstMoves).toEqual([{ move: 'e4', games: 3 }, { move: 'd4', games: 1 }]);
  });

  it('splits Black by first move and scores it from their side', () => {
    expect(summary.blackVsE4).toMatchObject({ games: 1, score: 1, openings: [{ name: 'Italian Game' }] });
    expect(summary.blackVsD4).toMatchObject({ games: 1, score: 0, openings: [{ name: 'No opening recorded', codes: [] }] });
    // An unfinished game says nothing about the score
    expect(summary.blackVsOther).toMatchObject({ games: 1, score: null });
  });
});

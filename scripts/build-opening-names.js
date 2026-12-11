/**
 * Builds src/services/openings/openingNames.json from the CC0 tables a.tsv..e.tsv of
 * github.com/lichess-org/chess-openings.
 *
 *   node scripts/build-opening-names.js <folder holding the .tsv files>
 */
const fs = require('fs');
const path = require('path');
const { Chess } = require('chess.js');

const source = process.argv[2];
const names = {};

for (const letter of 'abcde') {
  const rows = fs.readFileSync(path.join(source, `${letter}.tsv`), 'utf8').trim().split('\n').slice(1);
  for (const row of rows) {
    const [, name, pgn] = row.trim().split('\t');
    const chess = new Chess();
    for (const token of pgn.split(' ')) {
      if (!/^\d/.test(token)) chess.move(token);
    }
    names[chess.fen().split(' ').slice(0, 4).join(' ')] = name;
  }
}

const target = path.join(__dirname, '../src/services/openings/openingNames.json');
fs.writeFileSync(target, JSON.stringify(names));
console.log(`${Object.keys(names).length} positions -> ${target}`);

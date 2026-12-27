/**
 * Builds src/services/openings/openingNames.json (position -> name) and ecoFamilies.json
 * (ECO code -> opening) from the CC0 tables a.tsv..e.tsv of github.com/lichess-org/chess-openings.
 *
 *   node scripts/build-opening-names.js <folder holding the .tsv files>
 */
const fs = require('fs');
const path = require('path');
const { Chess } = require('chess.js');

const source = process.argv[2];
const names = {};
const familiesByCode = {};

// Codes that also hold whatever has no code of its own, where the most named line misleads
const MIXED_CODES = {
  A00: 'Irregular first moves',
  A40: "Queen's Pawn, unusual replies",
  A41: "Queen's Pawn, unusual replies",
  A48: 'Indian Defense',
  B00: "King's Pawn, unusual replies",
  C40: "King's Knight Opening",
  C44: "King's Knight Opening",
  D00: "Queen's Pawn Game",
  E00: 'Indian Defense',
  E10: 'Indian Defense',
};

// Taking or declining makes a different opening only in the Queen's Gambit
const familyOf = name => name.split(/[:,]/)[0].replace(/(?<!Queen's Gambit) (Accepted|Declined)$/, '');

function commonest(items) {
  const counts = new Map();
  items.forEach(item => counts.set(item, (counts.get(item) ?? 0) + 1));
  return [...counts].sort((a, b) => b[1] - a[1])[0][0];
}

for (const letter of 'abcde') {
  const rows = fs.readFileSync(path.join(source, `${letter}.tsv`), 'utf8').trim().split('\n').slice(1);
  for (const row of rows) {
    const [eco, name, pgn] = row.trim().split('\t');
    (familiesByCode[eco] ??= []).push(familyOf(name));
    const chess = new Chess();
    for (const token of pgn.split(' ')) {
      if (!/^\d/.test(token)) chess.move(token);
    }
    names[chess.fen().split(' ').slice(0, 4).join(' ')] = name;
  }
}

const families = Object.fromEntries(Object.entries(familiesByCode)
  .map(([eco, all]) => [eco, MIXED_CODES[eco] ?? commonest(all)]));

function write(file, data) {
  const target = path.join(__dirname, '../src/services/openings', file);
  fs.writeFileSync(target, JSON.stringify(data));
  console.log(`${Object.keys(data).length} entries -> ${target}`);
}

write('openingNames.json', names);
write('ecoFamilies.json', families);

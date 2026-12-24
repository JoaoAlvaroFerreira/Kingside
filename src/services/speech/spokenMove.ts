/** Moves as a person says them, and what a person said back into a move. */

const PIECES: Record<string, string> = { N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' };

const SAN = /^([NBRQK])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([NBRQ]))?/;

/** Letters are capitals because a voice may read a lone "a" as the article. */
export function spokenMove(san: string): string {
  const ending = san.includes('#') ? ' checkmate' : san.includes('+') ? ' check' : '';
  if (san.startsWith('O-O-O')) return `castles queenside${ending}`;
  if (san.startsWith('O-O')) return `castles kingside${ending}`;

  const match = SAN.exec(san);
  if (!match) return san;
  const [, piece, file, rank, takes, square, promotion] = match;
  const words = [
    piece && PIECES[piece],
    file?.toUpperCase(),
    rank,
    takes && 'takes',
    square.toUpperCase(),
    promotion && `promotes to ${PIECES[promotion]}`,
  ];
  return words.filter(Boolean).join(' ') + ending;
}

const WORDS: Record<string, string> = {
  knight: 'N', knights: 'N', night: 'N', nights: 'N', nite: 'N', horse: 'N',
  bishop: 'B', bishops: 'B',
  rook: 'R', rooks: 'R', rock: 'R', brook: 'R', ruk: 'R',
  queen: 'Q', queens: 'Q',
  king: 'K', kings: 'K',
  a: 'a', hey: 'a', ay: 'a', eh: 'a', alpha: 'a',
  b: 'b', be: 'b', bee: 'b', bravo: 'b',
  c: 'c', see: 'c', sea: 'c', charlie: 'c',
  d: 'd', dee: 'd', delta: 'd',
  e: 'e', he: 'e', echo: 'e',
  f: 'f', eff: 'f', of: 'f', foxtrot: 'f',
  g: 'g', gee: 'g', golf: 'g',
  h: 'h', age: 'h', aitch: 'h', hotel: 'h',
  one: '1', won: '1', two: '2', three: '3', tree: '3', free: '3', four: '4', for: '4', fore: '4',
  five: '5', six: '6', seven: '7', eight: '8', ate: '8',
  before: 'b4',
};

/** What was said, written like a SAN move without "x", "=" or check: "Nbd7", "ed5", "e8Q". */
function toCode(heard: string): string {
  const tokens = heard
    .toLowerCase()
    .replace(/\b(promot\w*|equals)( to)?( an?)?\b/g, ' ')
    .replace(/\b8([1-8])\b/g, 'a$1')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

  return tokens.map((token, i) => {
    const previous = tokens[i - 1] ?? '';
    const next = tokens[i + 1] ?? '';
    // "c to" is c2, but the "to" in "knight to f3" or "b to d7" is only a word
    if (token === 'to' || token === 'too') {
      const afterFile = /^[a-h]$/.test(WORDS[previous] ?? '');
      return afterFile && !/^[a-h]/.test(WORDS[next] ?? next) ? '2' : '';
    }
    if (token === 'the') return /^[1-8]$/.test(WORDS[next] ?? next) ? 'd' : '';
    if (WORDS[token]) return WORDS[token];
    if (/^[nrqk]?[a-h]?[1-8]?x?[a-h][1-8]$/.test(token)) {
      return token.replace('x', '').replace(/^[nrqk]/, letter => letter.toUpperCase());
    }
    return /^[1-8]$/.test(token) ? token : '';
  }).join('');
}

/** Ways to say a move, from the one that names it fully to the ones that leave something out. */
function codesFor(san: string): { exact: string; loose: string[] } {
  const [, piece = '', file = '', rank = '', , square, promotion = ''] = SAN.exec(san)!;
  return {
    exact: `${piece}${file}${rank}${square}${promotion}`,
    loose: [`${piece}${square}${promotion}`, `${piece}${file}${rank}${square}`, `${piece}${square}`],
  };
}

/** b, c, d, e and g rhyme, and are what a recognizer most often mixes up. */
const rhymes = (code: string) => code.replace(/[bcdeg]/g, 'e');

export interface HeardMove {
  /** One move when understood, several when it could be any of them, none when it fits nothing. */
  moves: string[];
  /** Only a rhyming letter made it fit, so the user should be able to see what was taken. */
  guessed: boolean;
}

function castlingMoves(heard: string, legal: string[]): string[] {
  const long = legal.filter(san => san.startsWith('O-O-O'));
  const short = legal.filter(san => /^O-O(?!-O)/.test(san));
  if (/queen|long/i.test(heard)) return long;
  if (/king|short/i.test(heard)) return short;
  return [...short, ...long];
}

/** `heard` is the recognizer's alternatives, best first; `legal` the SAN moves of the position. */
export function matchSpokenMove(heard: string[], legal: string[]): HeardMove {
  const pieceMoves = legal
    .filter(san => !san.startsWith('O-O'))
    .map(san => ({ san, ...codesFor(san) }));

  const readings = heard.map(text => {
    if (/\bcast/i.test(text)) return { castling: castlingMoves(text, legal), code: '' };
    return { castling: null, code: toCode(text) };
  });

  const attempts: Array<(reading: typeof readings[number]) => string[]> = [
    r => r.castling ?? pieceMoves.filter(m => m.exact === r.code).map(m => m.san),
    r => pieceMoves.filter(m => m.loose.includes(r.code)).map(m => m.san),
    r => pieceMoves.filter(m => rhymes(m.exact) === rhymes(r.code)).map(m => m.san),
  ];

  let several: HeardMove | null = null;
  for (const [level, attempt] of attempts.entries()) {
    for (const reading of readings) {
      if (!reading.castling && !reading.code) continue;
      const moves = attempt(reading);
      const guessed = level === 2;
      if (moves.length === 1) return { moves, guessed };
      if (moves.length > 1) several ??= { moves, guessed };
    }
    // "knight d7" with two knights is a real question; a rhyme must not answer it
    if (several) return several;
  }
  return { moves: [], guessed: false };
}

import { PGNService } from '../PGNService';
import { decodeCp1252, isMisdecoded } from '../decodePgn';
import { MoveNode } from '@utils/MoveTree';

const treeOf = (pgn: string) => PGNService.toMoveTree(PGNService.parseMultipleGames(pgn)[0]);

const paths = (nodes: MoveNode[], prefix: string[] = []): string[] =>
  nodes.flatMap(node => {
    const path = [...prefix, node.san];
    return node.children.length ? paths(node.children, path) : [path.join(' ')];
  });

const linesOf = (pgn: string) => paths(treeOf(pgn).getRootMoves());

describe('reading imperfect PGNs', () => {
  it('reads castling written with zeros, leaving results and comments headers alone', () => {
    const pgn = '[Event "A"]\n[Result "0-1"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. 0-0 Nf6 0-1';
    expect(linesOf(pgn)).toEqual(['e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6']);
    expect(PGNService.parseMultipleGames(pgn)[0].headers.Result).toBe('0-1');
  });

  it('reads long castling written with zeros', () => {
    const pgn = '1. d4 d5 2. Nc3 Nc6 3. Bf4 Bf5 4. Qd2 Qd7 5. 0-0-0 0-0-0';
    expect(linesOf(pgn)[0].endsWith('O-O-O O-O-O')).toBe(true);
  });

  it('reads zero castling followed by a novelty mark', () => {
    expect(linesOf('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. 0-0N Nf6')[0]).toContain('O-O Nf6');
  });

  it('reads annotation codes with trailing marks', () => {
    expect(linesOf('1. e4 $1N e5 $18+ 2. Nf3 $5= (2. Bc4 $1+) 2... Nc6'))
      .toEqual(['e4 e5 Nf3 Nc6', 'e4 e5 Bc4']);
  });

  it('reads headers containing escaped brackets', () => {
    const [game] = PGNService.parseMultipleGames('[Black "8.Ba4 \\[Alternative\\] #1"]\n\n1. e4 *');
    expect(game.headers.Black).toBe('8.Ba4 [Alternative] #1');
  });

  it('does not report a broken sideline as a cut line', () => {
    const [game] = PGNService.parseMultipleGames('1. e4 (1. d4 Ke2) 1... e5');
    PGNService.toMoveTree(game);
    expect(game.truncated).toBeUndefined();
  });

  it('stops a line at an illegal move instead of attaching later moves elsewhere', () => {
    const pgn = '1. e4 e5 2. Nf6 Nc6 3. Bc4';
    const games = PGNService.parseMultipleGames(pgn);
    const tree = PGNService.toMoveTree(games[0]);
    expect(paths(tree.getRootMoves())).toEqual(['e4 e5']);
    expect(games[0].truncated).toBe(true);
  });

  it('keeps the alternatives to an illegal move', () => {
    expect(linesOf('1. e4 e5 2. Nf6 (2. Nf3 Nc6) 2... Nc6')).toEqual(['e4 e5 Nf3 Nc6']);
  });

  it.each(['--', 'Z0'])('stops at the null move %s without reporting a fault', nullMove => {
    const games = PGNService.parseMultipleGames(`1. e4 e5 2. ${nullMove} Nc6`);
    const tree = PGNService.toMoveTree(games[0]);
    expect(paths(tree.getRootMoves())).toEqual(['e4 e5']);
    expect(games[0].truncated).toBeUndefined();
  });

  it('adds alternatives to the very first move beside it', () => {
    expect(linesOf('1. e4 (1. d4 d5) (1. c4) 1... c5')).toEqual(['e4 c5', 'd4 d5', 'c4']);
  });

  it('skips and counts a game with an impossible start position', () => {
    const bad = '[Event "A"]\n[SetUp "1"]\n[FEN "8/8/8/8/8/8/8/8 w - - 0 1"]\n\n*';
    const good = '[Event "B"]\n\n1. e4 *';
    const { games, skipped } = PGNService.parsePgn(`${bad}\n\n${good}`);
    expect(games.map(g => g.headers.Event)).toEqual(['B']);
    expect(skipped).toBe(1);
  });

  it('ignores % escape lines', () => {
    const { games, skipped } = PGNService.parsePgn('% BOOKTITLE x\n[Event "A"]\n\n1. e4 *');
    expect(games).toHaveLength(1);
    expect(skipped).toBe(0);
  });
});

describe('decodeCp1252', () => {
  it('decodes accented letters and the characters Latin-1 lacks', () => {
    const bytes = Buffer.from([0x47, 0x72, 0xfc, 0x6e, 0x92, 0x96]).toString('base64');
    expect(decodeCp1252(bytes)).toBe('Grün’–');
  });

  it('recognises text that was not UTF-8', () => {
    expect(isMisdecoded(Buffer.from([0x47, 0xfc]).toString('utf8'))).toBe(true);
    expect(isMisdecoded('Grün')).toBe(false);
  });
});

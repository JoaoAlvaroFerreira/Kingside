import { Chess } from 'chess.js';
import { PGNService } from '@services/pgn/PGNService';
import { nameImported, savedGameColor, toUserGame } from '../myGame';

const START = new Chess().fen();
const base = { source: 'maia' as const, userName: '', opponent: 'Maia (1500)', result: '0-1', moves: ['e4', 'c5'], startFen: START };
const now = new Date(2026, 0, 5);

describe('toUserGame', () => {
  it('puts the player on the side they had', () => {
    expect(toUserGame({ ...base, playedAs: 'black' }, now)).toMatchObject({
      white: 'Maia (1500)', black: 'User', result: '0-1', date: '2026.01.05', moves: ['e4', 'c5'], startFen: undefined,
    });
  });

  it('writes a PGN that reads back, from a later position with Black to move too', () => {
    const chess = new Chess();
    chess.move('e4');
    const game = toUserGame({ ...base, playedAs: 'white', startFen: chess.fen(), moves: ['c5', 'Nf3', 'd6'] }, now);
    const [parsed] = PGNService.parseMultipleGames(game.pgn);
    expect(PGNService.toUserGame(parsed)).toMatchObject({
      white: 'User', result: '0-1', startFen: chess.fen(), moves: ['c5', 'Nf3', 'd6'],
    });
  });

  it('uses the name from Settings', () => {
    expect(toUserGame({ ...base, userName: ' Ana ', playedAs: 'white' }, now).white).toBe('Ana');
  });
});

describe('savedGameColor', () => {
  const imported = (white: string, black: string) => ({ ...toUserGame({ ...base, playedAs: 'white' }, now), id: 'x', white, black });

  it('knows the side of a game against Maia, also after the name was changed', () => {
    expect(savedGameColor(toUserGame({ ...base, playedAs: 'black' }, now), 'Ana')).toBe('black');
    expect(savedGameColor(toUserGame({ ...base, playedAs: 'white' }, now), '')).toBe('white');
  });

  it('finds the name from Settings in an imported game', () => {
    expect(savedGameColor(imported('Bo', 'ana'), 'Ana')).toBe('black');
    expect(savedGameColor(imported('Bo', 'Cy'), 'Ana')).toBeNull();
  });

  it('asks for Analysis Board games and imports without names', () => {
    expect(savedGameColor(toUserGame({ ...base, source: 'board', opponent: 'Bo', playedAs: 'white' }, now), '')).toBeNull();
    expect(savedGameColor(imported('User', 'Opponent'), '')).toBeNull();
  });
});

describe('nameImported', () => {
  it('names a game that has no names', () => {
    expect(nameImported({ white: '?', black: '?' }, '')).toEqual({ white: 'User', black: 'Opponent' });
    expect(nameImported({ white: 'Unknown', black: 'Unknown' }, 'Ana')).toEqual({ white: 'Ana', black: 'Opponent' });
  });

  it('keeps the names a PGN has', () => {
    const game = { white: 'Carlsen', black: '?' };
    expect(nameImported(game, 'Ana')).toBe(game);
  });
});

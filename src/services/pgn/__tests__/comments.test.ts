import { commentAround, joinComments } from '../comments';
import { buildChapters } from '../buildChapters';
import { addChapters } from '../importDraft';
import { PGNService } from '../PGNService';
import type { Chapter } from '@types';

const build = async (...games: string[]) => {
  const text = games.map(moves => `[ChapterName "A"]\n\n${moves} *`).join('\n\n');
  return (await buildChapters(PGNService.parseMultipleGames(text), 'white')).chapters;
};

describe('joinComments', () => {
  it('keeps both, without repeating a paragraph', () => {
    expect(joinComments('one\n\ntwo', 'two\n\nthree')).toBe('one\n\ntwo\n\nthree');
    expect(joinComments(undefined, undefined)).toBeUndefined();
  });
});

describe('commentAround', () => {
  it('puts the move back into a sentence written around it', () => {
    expect(commentAround('Here we can also start with', 'O-O', ', but c5 first is better.'))
      .toBe('Here we can also start with O-O, but c5 first is better.');
  });

  it('leaves a finished sentence alone', () => {
    expect(commentAround('A mistake.', 'Nf3', 'It drops a pawn.')).toBe('A mistake. It drops a pawn.');
  });
});

describe('comments across an import', () => {
  it('keeps what every game says about a move they share', async () => {
    const [chapter] = await build('1. e4 {first} e5', '1. e4 {second} c5', '1. e4 {first} e6');
    expect(chapter.moveTree.rootMoves[0].comment).toBe('first\n\nsecond');
  });

  it('keeps comments written before a move', async () => {
    const [chapter] = await build('1. e4 e5 ({Sharper is} 1... c5) 2. Nf3');
    expect(chapter.moveTree.rootMoves[0].children[1].comment).toBe('Sharper is c5');
  });

  it('keeps the introduction of every game', async () => {
    const [chapter] = await build('{Welcome} 1. e4 e5', '{Part two} 1. d4 d5');
    expect(chapter.moveTree.rootComment).toBe('Welcome\n\nPart two');
  });

  it('keeps text hung on a null move', async () => {
    const [chapter] = await build('{Welcome} 1. Z0 {Hello}', '1. e4 e5 (1... -- {White wants d4})');
    expect(chapter.moveTree.rootComment).toBe('Welcome\n\nHello');
    expect(chapter.moveTree.rootMoves[0].comment).toBe('White wants d4');
  });

  it('keeps a chapter that is only text, for reading', async () => {
    const [chapter] = await build('{Welcome to the course}');
    expect(chapter.moveTree.rootComment).toBe('Welcome to the course');
    expect(chapter.lines).toEqual([]);
  });

  it('adds missing comments when a file is imported again, keeping ids and lines', async () => {
    const [old] = await build('1. e4 {second} e5');
    const existing: Chapter = {
      ...old, id: 'old', pgn: '', order: 0, createdAt: new Date(0), updatedAt: new Date(0),
    };
    const [result] = addChapters([existing], await build('{Intro} 1. e4 {first} e5', '1. e4 {second} e5'), () => 'x');

    expect(result.id).toBe('old');
    expect(result.lines).toEqual(old.lines);
    expect(result.moveTree.rootComment).toBe('Intro');
    expect(result.moveTree.rootMoves[0].comment).toBe('second\n\nfirst');
  });
});

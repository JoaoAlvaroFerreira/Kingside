import { spokenComment } from '../spokenComment';

describe('spokenComment', () => {
  it.each([
    ['The plan is 12.Nf3 and 13. O-O!', 'The plan is knight F3 and castles kingside'],
    ['After 7...cxd4 White recaptures.', 'After C takes D4 White recaptures.'],
    ['Better is Rxe8+!? here', 'Better is rook takes E8 check here'],
    ['0-0-0 +=', 'castles queenside slightly better for White'],
    ['Qh5 +-', 'queen H5 White is winning'],
    ['Black holds = .', 'Black holds equal.'],
    ['[%cal Ge2e4] Why not e4?', 'Why not E4'],
    ['Is this good? Yes!', 'Is this good? Yes!'],
    ['A well-known idea from 1987', 'A well-known idea from 1987'],
    ['e8=Q# ends it', 'E8 promotes to queen checkmate ends it'],
    ['He won 1-0 in 25 moves.', 'He won 1-0 in 25 moves.'],
  ])('%s', (comment, spoken) => expect(spokenComment(comment)).toBe(spoken));
});

import { boardBudget } from '../boardBudget';

describe('boardBudget', () => {
  it('fills the height of a landscape tablet', () => {
    expect(boardBudget(1280, 700)).toBe(688);
  });

  it('leaves the panel its width on a 4:3 tablet', () => {
    expect(boardBudget(1024, 700)).toBe(684);
  });

  it('never exceeds a short phone container', () => {
    expect(boardBudget(890, 300)).toBe(288);
  });

  it('shares the width when a chapter panel narrows the container', () => {
    expect(boardBudget(550, 700)).toBe(330);
  });
});

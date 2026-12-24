import { distinctVoices } from '../distinctVoices';

const voice = (name: string, country = 'GB') => ({ name, country, quality: 400 });
const names = (chosen?: string, sounds: Record<string, string | null> = { a: 'x', b: 'x', c: 'y', d: null }) =>
  distinctVoices([voice('b'), voice('a'), voice('c'), voice('d'), voice('u', 'US')], { ...sounds, u: 'x' }, chosen)
    .map(v => v.name);

describe('distinctVoices', () => {
  it('lists each sound once per accent, and keeps a voice it could not try', () => {
    expect(names()).toEqual(['a', 'c', 'd', 'u']);
  });

  it('keeps the chosen voice of two that sound alike', () => {
    expect(names('b')).toEqual(['b', 'c', 'd', 'u']);
  });
});

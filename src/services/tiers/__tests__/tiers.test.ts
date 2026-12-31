import { canAddRepertoires, canFindPosition, canUse } from '../tiers';
import { RepertoireColor } from '@types';
import { STARTER_IDS } from '@services/starter/starterIds';

const held = (...colors: RepertoireColor[]) => colors.map((color, i) => ({ id: `own-${i}`, color }));

describe('repertoire limit', () => {
  it('lets Free hold two of each colour', () => {
    expect(canAddRepertoires('free', held('white'), ['white'])).toBe(true);
    expect(canAddRepertoires('free', held('white', 'white'), ['white'])).toBe(false);
    expect(canAddRepertoires('free', held('white', 'white'), ['black'])).toBe(true);
  });

  it('refuses a both-colour import if either side is full', () => {
    expect(canAddRepertoires('free', held('black', 'black'), ['white', 'black'])).toBe(false);
  });

  it('does not count the starter repertoires', () => {
    const starter = { id: STARTER_IDS.white, color: 'white' as const };
    expect(canAddRepertoires('free', [starter, ...held('white')], ['white'])).toBe(true);
  });

  it('does not limit Pro', () => {
    expect(canAddRepertoires('pro', held('white', 'white', 'white'), ['white'])).toBe(true);
  });
});

describe('Find Position depth', () => {
  // 1. e4 e5 2. Nf3 Nc6, then 3. Bb5
  const fourPlies = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
  const fivePlies = 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';

  it('answers Free up to four half-moves', () => {
    expect(canFindPosition('free', fourPlies)).toBe(true);
    expect(canFindPosition('free', fivePlies)).toBe(false);
  });

  it('answers Pro at any depth', () => {
    expect(canFindPosition('pro', fivePlies)).toBe(true);
  });
});

it('keeps Pro features from Free', () => {
  expect(canUse('alternatives', 'free')).toBe(false);
  expect(canUse('alternatives', 'pro')).toBe(true);
});

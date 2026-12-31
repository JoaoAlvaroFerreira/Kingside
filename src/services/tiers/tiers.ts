/**
 * What Free and Pro get, as data (AUTH_DESIGN.md).
 *
 * These are soft gates: the source is public, so a rebuild removes them. A limit stops
 * *adding*, never reading - whatever the user already made stays theirs.
 */

import { RepertoireColor } from '@types';
import { isStarterRepertoire } from '@services/starter/starterIds';

export type Tier = 'free' | 'pro';

export const FREE_REPERTOIRES_PER_COLOR = 2;
/** Find Position answers for positions reached in this many half-moves or fewer. */
export const FREE_FIND_POSITION_PLIES = 4;

/** Everything Pro unlocks, in the order the paywall lists it. */
export const PRO_FEATURES = {
  repertoires: {
    title: 'Unlimited repertoires',
    description: `Free holds ${FREE_REPERTOIRES_PER_COLOR} of your own for each colour.`,
  },
  findPosition: {
    title: 'Find Position at any depth',
    description: `Free looks up the first ${FREE_FIND_POSITION_PLIES / 2} moves of each side.`,
  },
  semiLearn: {
    title: 'Semi-learn',
    description: 'Each move is shown until you have played it once.',
  },
  widthFirst: {
    title: 'Width-first drilling',
    description: 'Take every line a few moves deep before going deeper.',
  },
  blindfold: {
    title: 'Blindfold training',
    description: 'Drill lines without seeing the pieces, or have them read aloud.',
  },
  alternatives: {
    title: 'Alternatives',
    description: 'Mid-drill, practise your answers to the opponent’s other replies.',
  },
  openingBooks: {
    title: 'Opening books',
    description: 'Build move statistics from a whole Chess.com or Lichess account.',
  },
  prepareAgainst: {
    title: 'Prepare Against',
    description: 'See what a specific opponent plays, beside your own repertoire.',
  },
} as const;

export type Feature = keyof typeof PRO_FEATURES;

export function canUse(_feature: Feature, tier: Tier): boolean {
  return tier === 'pro';
}

/**
 * Whether repertoires of these colours, one per entry, can be added to the existing ones.
 * The starter repertoires the app comes with take no room.
 */
export function canAddRepertoires(
  tier: Tier,
  existing: Array<{ id: string; color: RepertoireColor }>,
  adding: RepertoireColor[],
): boolean {
  if (canUse('repertoires', tier)) return true;
  return adding.every(color => {
    const held = existing.filter(r => r.color === color && !isStarterRepertoire(r)).length;
    const wanted = adding.filter(c => c === color).length;
    return held + wanted <= FREE_REPERTOIRES_PER_COLOR;
  });
}

export function canFindPosition(tier: Tier, fen: string): boolean {
  if (canUse('findPosition', tier)) return true;
  const [, side, , , , moveNumber] = fen.split(' ');
  const ply = ((Number(moveNumber) || 1) - 1) * 2 + (side === 'b' ? 1 : 0);
  return ply <= FREE_FIND_POSITION_PLIES;
}

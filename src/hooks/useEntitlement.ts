import { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useStore } from '@store';
import { canUse, Feature } from '@services/tiers/tiers';

/** The user's tier, and the way to the paywall when they tap something above it. */
export function useEntitlement() {
  const tier = useStore(s => s.tier);
  const navigation = useNavigation<any>();

  const can = useCallback((feature: Feature) => canUse(feature, tier), [tier]);
  const showPaywall = useCallback(
    (feature: Feature) => navigation.navigate('Paywall', { feature }),
    [navigation]
  );
  /** Runs the action if the tier allows the feature, and offers Pro if not. */
  const withPro = useCallback(
    (feature: Feature, action: () => void) => (can(feature) ? action() : showPaywall(feature)),
    [can, showPaywall]
  );

  return { tier, can, showPaywall, withPro };
}

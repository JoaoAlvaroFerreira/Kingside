/**
 * How a Pro feature looks to a Free user: greyed, with a small lock, and a tap opens the
 * paywall. With Pro all of these draw exactly what they would without the lock.
 */

import React from 'react';
import {
  StyleProp, StyleSheet, Text, TextStyle, TouchableOpacity, TouchableOpacityProps, View,
} from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { useEntitlement } from '@hooks/useEntitlement';
import { Feature } from '@services/tiers/tiers';
import { createStyles, useColors } from '@/theme';

export function LockIcon({ color, size = 12 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 12 12">
      <Path d="M3.5 5.5 V3.5 a2.5 2.5 0 0 1 5 0 V5.5" stroke={color} strokeWidth={1.4} fill="none" />
      <Rect x={2} y={5.2} width={8} height={5.8} rx={1.2} fill={color} />
    </Svg>
  );
}

interface LockProps {
  feature: Feature;
  /** For a limit rather than a whole feature: whether it is reached. */
  locked?: boolean;
}

/** Text that gains a lock while the feature is out of reach. */
export function ProLabel({ feature, locked, style, children }: LockProps & {
  style?: StyleProp<TextStyle>;
  children: React.ReactNode;
}) {
  const styles = useStyles();
  const colors = useColors();
  const { can } = useEntitlement();
  if (!(locked ?? !can(feature))) return <Text style={style}>{children}</Text>;

  // The caller's colour may be meant for a bright fill, which a locked button does not have
  const { fontSize } = StyleSheet.flatten(style) ?? {};
  return (
    <View style={styles.label}>
      <LockIcon color={colors.text} size={fontSize} />
      <Text style={[style, styles.text]}>{children}</Text>
    </View>
  );
}

/** A button that runs its action, or offers Pro while the feature is out of reach. */
export function ProTouchable({ feature, locked, style, onPress, beforePaywall, ...rest }: LockProps & TouchableOpacityProps & {
  /** A Modal stays above any screen opened under it, so it closes itself here. */
  beforePaywall?: () => void;
}) {
  const styles = useStyles();
  const { can, showPaywall } = useEntitlement();
  const isLocked = locked ?? !can(feature);
  // Fading a bright button leaves it coloured, so its fill goes grey as well
  const isFilled = !!StyleSheet.flatten(style)?.backgroundColor;
  return (
    <TouchableOpacity
      {...rest}
      style={[style, isLocked && styles.locked, isLocked && isFilled && styles.lockedFill]}
      accessibilityHint={isLocked ? 'Part of Pro' : undefined}
      onPress={isLocked ? () => { beforePaywall?.(); showPaywall(feature); } : onPress}
    />
  );
}

const useStyles = createStyles(colors => ({
  label: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  text: { flexShrink: 1, color: colors.text },
  locked: { opacity: 0.5 },
  lockedFill: { backgroundColor: colors.control },
}));

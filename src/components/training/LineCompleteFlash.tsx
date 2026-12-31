import React, { useEffect, useRef, useState } from 'react';
import { Animated, NativeModules, StyleSheet } from 'react-native';
import { useStore } from '@store';
import { Icon } from '@components/Icon';
import { createStyles, useColors } from '@/theme';

/** Dings and flashes a check over the board each time `active` turns on. */
export function LineCompleteFlash({ active }: { active: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  const [progress] = useState(() => new Animated.Value(1));
  // Starts at `active`, so resuming a session saved on the rating panel stays quiet
  const wasActive = useRef(active);

  useEffect(() => {
    const started = active && !wasActive.current;
    wasActive.current = active;
    if (!started) return;

    if (!useStore.getState().lineSoundMuted) NativeModules.LineCompleteSound?.play();
    progress.setValue(0);
    Animated.timing(progress, { toValue: 1, duration: 1000, useNativeDriver: true }).start();
  }, [active, progress]);

  const opacity = progress.interpolate({
    inputRange: [0, 0.12, 0.65, 1],
    outputRange: [0, 1, 1, 0],
  });
  const scale = progress.interpolate({
    inputRange: [0, 0.2, 0.3, 1],
    outputRange: [0.4, 1.15, 1, 1],
  });

  return (
    <Animated.View pointerEvents="none" style={[styles.overlay, { opacity }]}>
      <Animated.View style={[styles.badge, { transform: [{ scale }] }]}>
        <Icon name="check" color={colors.onFill} size={72} strokeWidth={3} />
      </Animated.View>
    </Animated.View>
  );
}

const useStyles = createStyles(colors => ({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 200,
  },
  badge: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));

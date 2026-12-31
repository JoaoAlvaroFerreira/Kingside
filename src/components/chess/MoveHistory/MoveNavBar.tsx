/**
 * Move navigation arrows, with an optional settings gear. Separate from the move list so
 * a game can still be stepped through when the list is hidden.
 */

import React from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Icon } from '@components/Icon';
import { createStyles, useColors } from '@/theme';

interface MoveNavBarProps {
  onGoBack: () => void;
  onGoForward: () => void;
  onGoToStart: () => void;
  onGoToEnd: () => void;
  onSettingsPress?: () => void;
  canGoBack: boolean;
  canGoForward: boolean;
}

export function MoveNavBar({
  onGoBack,
  onGoForward,
  onGoToStart,
  onGoToEnd,
  onSettingsPress,
  canGoBack,
  canGoForward,
}: MoveNavBarProps) {
  const styles = useStyles();
  const colors = useColors();
  const buttons = [
    { icon: 'first' as const, label: 'First move', onPress: onGoToStart, enabled: canGoBack },
    { icon: 'previous' as const, label: 'Previous move', onPress: onGoBack, enabled: canGoBack },
    { icon: 'next' as const, label: 'Next move', onPress: onGoForward, enabled: canGoForward },
    { icon: 'last' as const, label: 'Last move', onPress: onGoToEnd, enabled: canGoForward },
  ];

  return (
    <View style={styles.navigation}>
      {/* Takes what room is left, so the arrows are centred where there is enough of it */}
      <View style={styles.side} />
      <View style={styles.navButtons}>
        {buttons.map(({ icon, label, onPress, enabled }) => (
          <TouchableOpacity
            key={icon}
            style={[styles.navButton, !enabled && styles.navButtonDisabled]}
            onPress={onPress}
            disabled={!enabled}
            accessibilityLabel={label}
          >
            <Icon name={icon} color={colors.text} size={22} />
          </TouchableOpacity>
        ))}
      </View>
      <View style={[styles.side, onSettingsPress && styles.settings]}>
        {onSettingsPress && (
          <TouchableOpacity style={styles.settingsButton} onPress={onSettingsPress} accessibilityLabel="Board options">
            <Icon name="settings" color={colors.text} size={22} />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const useStyles = createStyles(colors => ({
  navigation: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
    paddingTop: 4,
  },
  navButtons: {
    flexDirection: 'row',
    gap: 6,
  },
  navButton: {
    backgroundColor: colors.control,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  navButtonDisabled: {
    opacity: 0.4,
  },
  side: { flex: 1 },
  settings: {
    // The gear and a gap: without a minimum it would shrink under the arrows
    minWidth: 58,
    alignItems: 'flex-end',
  },
  settingsButton: {
    backgroundColor: colors.control,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
}));

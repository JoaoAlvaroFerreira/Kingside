/**
 * Move navigation arrows, with an optional settings gear. Separate from the move list so
 * a game can still be stepped through when the list is hidden.
 */

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';

interface MoveNavBarProps {
  onGoBack: () => void;
  onGoForward: () => void;
  onGoToStart: () => void;
  onGoToEnd: () => void;
  onSettingsPress?: () => void;
  /** Play on against the computer from this position. */
  onPlayPress?: () => void;
  canGoBack: boolean;
  canGoForward: boolean;
}

export function MoveNavBar({
  onGoBack,
  onGoForward,
  onGoToStart,
  onGoToEnd,
  onSettingsPress,
  onPlayPress,
  canGoBack,
  canGoForward,
}: MoveNavBarProps) {
  const buttons = [
    { icon: '⏮', onPress: onGoToStart, enabled: canGoBack },
    { icon: '◀', onPress: onGoBack, enabled: canGoBack },
    { icon: '▶', onPress: onGoForward, enabled: canGoForward },
    { icon: '⏭', onPress: onGoToEnd, enabled: canGoForward },
  ];

  return (
    <View style={styles.navigation}>
      {onPlayPress && (
        <TouchableOpacity
          style={styles.playButton}
          onPress={onPlayPress}
          accessibilityLabel="Play from here against the computer"
        >
          <Text style={styles.playText}>Play</Text>
        </TouchableOpacity>
      )}
      <View style={styles.navButtons}>
        {buttons.map(({ icon, onPress, enabled }) => (
          <TouchableOpacity
            key={icon}
            style={[styles.navButton, !enabled && styles.navButtonDisabled]}
            onPress={onPress}
            disabled={!enabled}
          >
            <Text style={styles.navButtonText}>{icon}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {onSettingsPress && (
        <TouchableOpacity style={styles.settingsButton} onPress={onSettingsPress}>
          <Text style={styles.navButtonText}>⚙️</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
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
    backgroundColor: '#4a4a4a',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 4,
  },
  navButtonDisabled: {
    opacity: 0.4,
  },
  navButtonText: {
    color: '#e0e0e0',
    fontSize: 18,
  },
  playButton: {
    position: 'absolute',
    left: 0,
    backgroundColor: '#4a4a4a',
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 4,
  },
  playText: {
    color: '#e0e0e0',
    fontSize: 14,
    fontWeight: '600',
  },
  settingsButton: {
    position: 'absolute',
    right: 0,
    backgroundColor: '#4a4a4a',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 4,
  },
});

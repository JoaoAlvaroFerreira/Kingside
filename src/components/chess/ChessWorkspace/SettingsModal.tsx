/**
 * SettingsModal - Per-screen settings configuration
 */

import React, { useState } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  Switch,
  ScrollView,
} from 'react-native';
import { ScreenKey, ScreenSettings } from '@types';
import { useStore } from '@store';
import { SpeechSpeed } from '@components/chess/BlindfoldBoard/BlindfoldPanel';
import { voiceAvailable } from '@services/speech/voice';
import { Icon } from '@components/Icon';
import { createStyles, useColors } from '@/theme';

interface SettingsModalProps {
  visible: boolean;
  onClose: () => void;
  screenKey: ScreenKey;
  currentSettings: ScreenSettings;
  /** Play against the computer from the position on the board. */
  onPlayFromPosition?: () => void;
  /** While the pieces are hidden: how fast moves are read. */
  showSpeechSpeed?: boolean;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  visible,
  onClose,
  screenKey,
  currentSettings,
  onPlayFromPosition,
  showSpeechSpeed,
}) => {
  const styles = useStyles();
  const colors = useColors();
  const updateScreenSettings = useStore(s => s.updateScreenSettings);

  const [orientation, setOrientation] = useState(currentSettings.orientation);
  const [engineEnabled, setEngineEnabled] = useState(currentSettings.engineEnabled);
  const [coordinatesVisible, setCoordinatesVisible] = useState(currentSettings.coordinatesVisible);
  const [moveHistoryVisible, setMoveHistoryVisible] = useState(currentSettings.moveHistoryVisible);
  const [boardSize, setBoardSize] = useState(currentSettings.boardSize || 'small');
  const [visibleTabs, setVisibleTabs] = useState(currentSettings.visibleTabs);

  const voice = useStore(s => s.voice);
  const saveVoice = useStore(s => s.saveVoice);
  /** Null until changed here, so a speed set elsewhere is not overwritten. */
  const [rate, setRate] = useState<number | null>(null);

  const showTabSettings = screenKey === 'analysis' || screenKey === 'repertoire';

  const handleSave = async () => {
    await updateScreenSettings(screenKey, {
      orientation,
      engineEnabled,
      coordinatesVisible,
      moveHistoryVisible,
      boardSize,
      visibleTabs,
    });
    if (rate !== null) await saveVoice({ ...voice, rate });
    setRate(null);
    onClose();
  };

  // Saves first, so a changed orientation is also the side you play
  const handlePlay = async () => {
    await handleSave();
    onPlayFromPosition?.();
  };

  const handleCancel = () => {
    // Reset to current settings
    setOrientation(currentSettings.orientation);
    setEngineEnabled(currentSettings.engineEnabled);
    setCoordinatesVisible(currentSettings.coordinatesVisible);
    setMoveHistoryVisible(currentSettings.moveHistoryVisible);
    setBoardSize(currentSettings.boardSize || 'small');
    setVisibleTabs(currentSettings.visibleTabs);
    setRate(null);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleCancel}
    >
      <View style={styles.overlay}>
        <View style={styles.modal}>
          <View style={styles.header}>
            <Text style={styles.title}>Board Settings</Text>
            <TouchableOpacity onPress={handleCancel}>
              <Icon name="close" color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.content}>
            {showSpeechSpeed && voiceAvailable && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Speech Speed</Text>
                <SpeechSpeed rate={rate ?? voice.rate} onChange={setRate} />
              </View>
            )}

            {/* Orientation */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Orientation</Text>
              <View style={styles.segmentedControl}>
                <TouchableOpacity
                  style={[
                    styles.segmentButton,
                    styles.segmentButtonLeft,
                    orientation === 'white' && styles.segmentButtonActive,
                  ]}
                  onPress={() => setOrientation('white')}
                >
                  <Text
                    style={[
                      styles.segmentButtonText,
                      orientation === 'white' && styles.segmentButtonTextActive,
                    ]}
                  >
                    White
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.segmentButton,
                    styles.segmentButtonRight,
                    orientation === 'black' && styles.segmentButtonActive,
                  ]}
                  onPress={() => setOrientation('black')}
                >
                  <Text
                    style={[
                      styles.segmentButtonText,
                      orientation === 'black' && styles.segmentButtonTextActive,
                    ]}
                  >
                    Black
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Board Size */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Board Size</Text>
              <View style={styles.segmentedControl}>
                <TouchableOpacity
                  style={[
                    styles.segmentButton,
                    styles.segmentButtonLeft,
                    boardSize === 'tiny' && styles.segmentButtonActive,
                  ]}
                  onPress={() => setBoardSize('tiny')}
                >
                  <Text
                    style={[
                      styles.segmentButtonText,
                      boardSize === 'tiny' && styles.segmentButtonTextActive,
                    ]}
                  >
                    XS
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.segmentButton,
                    boardSize === 'small' && styles.segmentButtonActive,
                  ]}
                  onPress={() => setBoardSize('small')}
                >
                  <Text
                    style={[
                      styles.segmentButtonText,
                      boardSize === 'small' && styles.segmentButtonTextActive,
                    ]}
                  >
                    S
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.segmentButton,
                    boardSize === 'medium' && styles.segmentButtonActive,
                  ]}
                  onPress={() => setBoardSize('medium')}
                >
                  <Text
                    style={[
                      styles.segmentButtonText,
                      boardSize === 'medium' && styles.segmentButtonTextActive,
                    ]}
                  >
                    M
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.segmentButton,
                    boardSize === 'large' && styles.segmentButtonActive,
                  ]}
                  onPress={() => setBoardSize('large')}
                >
                  <Text
                    style={[
                      styles.segmentButtonText,
                      boardSize === 'large' && styles.segmentButtonTextActive,
                    ]}
                  >
                    L
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.segmentButton,
                    styles.segmentButtonRight,
                    boardSize === 'xlarge' && styles.segmentButtonActive,
                  ]}
                  onPress={() => setBoardSize('xlarge')}
                >
                  <Text
                    style={[
                      styles.segmentButtonText,
                      boardSize === 'xlarge' && styles.segmentButtonTextActive,
                    ]}
                  >
                    XL
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Engine Analysis (includes eval bar) */}
            <View style={styles.section}>
              <View style={styles.switchRow}>
                <View style={styles.switchLabel}>
                  <Text style={styles.label}>Engine Analysis</Text>
                  <Text style={styles.hint}>Enable position evaluation and eval bar</Text>
                </View>
                <Switch
                  value={engineEnabled}
                  onValueChange={setEngineEnabled}
                  trackColor={{ false: colors.control, true: colors.accent }}
                  thumbColor={engineEnabled ? colors.onFill : colors.onFill}
                />
              </View>
            </View>

            {/* Coordinates */}
            <View style={styles.section}>
              <View style={styles.switchRow}>
                <View style={styles.switchLabel}>
                  <Text style={styles.label}>Board Coordinates</Text>
                  <Text style={styles.hint}>Show file and rank labels</Text>
                </View>
                <Switch
                  value={coordinatesVisible}
                  onValueChange={setCoordinatesVisible}
                  trackColor={{ false: colors.control, true: colors.accent }}
                  thumbColor={coordinatesVisible ? colors.onFill : colors.onFill}
                />
              </View>
            </View>

            {/* Move History */}
            {showTabSettings && (
            <View style={styles.section}>
              <View style={styles.switchRow}>
                <View style={styles.switchLabel}>
                  <Text style={styles.label}>Move History</Text>
                  <Text style={styles.hint}>Show the move list. The arrows stay either way</Text>
                </View>
                <Switch
                  value={moveHistoryVisible}
                  onValueChange={setMoveHistoryVisible}
                  trackColor={{ false: colors.control, true: colors.accent }}
                  thumbColor={moveHistoryVisible ? colors.onFill : colors.onFill}
                />
              </View>
            </View>
            )}

            {/* Tab Visibility */}
            {showTabSettings && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Tabs</Text>

                <View style={styles.switchRow}>
                  <View style={styles.switchLabel}>
                    <Text style={styles.label}>Your Games</Text>
                    <Text style={styles.hint}>Your imported games that reached this position</Text>
                  </View>
                  <Switch
                    value={visibleTabs.yourGames}
                    onValueChange={(value) => setVisibleTabs({ ...visibleTabs, yourGames: value })}
                    trackColor={{ false: colors.control, true: colors.accent }}
                    thumbColor={visibleTabs.yourGames ? colors.onFill : colors.onFill}
                  />
                </View>

                <View style={[styles.switchRow, styles.switchRowSpacing]}>
                  <View style={styles.switchLabel}>
                    <Text style={styles.label}>Master Games</Text>
                    <Text style={styles.hint}>Master games that reached this position</Text>
                  </View>
                  <Switch
                    value={visibleTabs.masterGames}
                    onValueChange={(value) => setVisibleTabs({ ...visibleTabs, masterGames: value })}
                    trackColor={{ false: colors.control, true: colors.accent }}
                    thumbColor={visibleTabs.masterGames ? colors.onFill : colors.onFill}
                  />
                </View>

                <View style={[styles.switchRow, styles.switchRowSpacing]}>
                  <View style={styles.switchLabel}>
                    <Text style={styles.label}>Find Position</Text>
                    <Text style={styles.hint}>Repertoire chapters containing this position — tap to jump there</Text>
                  </View>
                  <Switch
                    value={visibleTabs.findPosition}
                    onValueChange={(value) => setVisibleTabs({ ...visibleTabs, findPosition: value })}
                    trackColor={{ false: colors.control, true: colors.accent }}
                    thumbColor={visibleTabs.findPosition ? colors.onFill : colors.onFill}
                  />
                </View>
              </View>
            )}
            {onPlayFromPosition && (
              <TouchableOpacity style={styles.playButton} onPress={handlePlay}>
                <Icon name="play" color={colors.textSecondary} size={14} />
                <Text style={styles.playButtonText}>Play from position</Text>
              </TouchableOpacity>
            )}
          </ScrollView>

          {/* Footer */}
          <View style={styles.footer}>
            <TouchableOpacity style={styles.cancelButton} onPress={handleCancel}>
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.saveButton} onPress={handleSave}>
              <Text style={styles.saveButtonText}>Save</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const useStyles = createStyles(colors => ({
  overlay: {
    flex: 1,
    backgroundColor: colors.backdrop,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modal: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    width: '90%',
    maxWidth: 360,
    maxHeight: '80%',
    borderWidth: 1,
    borderColor: colors.border,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
  },
  content: {
    padding: 12,
  },
  section: {
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 8,
  },
  segmentedControl: {
    flexDirection: 'row',
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  segmentButton: {
    flex: 1,
    paddingVertical: 6,
    paddingHorizontal: 8,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 0.5,
    borderRightColor: colors.border,
  },
  segmentButtonLeft: {
    // Already has border from base
  },
  segmentButtonRight: {
    borderRightWidth: 0,
  },
  segmentButtonActive: {
    backgroundColor: colors.accent,
  },
  segmentButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  segmentButtonTextActive: {
    color: colors.onAccent,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  switchRowSpacing: {
    marginTop: 8,
  },
  switchLabel: {
    flex: 1,
    marginRight: 16,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 2,
  },
  hint: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  cancelButton: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: colors.surfaceRaised,
  },
  cancelButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  saveButton: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: colors.accent,
  },
  saveButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onAccent,
  },
  playButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingVertical: 8,
    marginBottom: 12,
  },
  playButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
}));

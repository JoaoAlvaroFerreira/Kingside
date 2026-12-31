import React from 'react';
import { Modal, View, Text, TouchableOpacity, Switch } from 'react-native';
import { useStore } from '@store';
import { Guidance } from '@types';
import { SpeechSpeed } from '@components/chess/BlindfoldBoard/BlindfoldPanel';
import { voiceAvailable } from '@services/speech/voice';
import { ProLabel, ProTouchable } from '@components/tiers/ProLock';
import { Icon } from '@components/Icon';
import { createStyles, useColors } from '@/theme';

interface SessionMenuProps {
  visible: boolean;
  onClose: () => void;
  guidance: Guidance;
  onChangeGuidance: (guidance: Guidance) => void;
  inAlternatives: boolean;
  alternativesDisabled: boolean;
  onAlternatives: () => void;
  onResume: () => void;
  onDeleteLine: () => void;
  playDisabled: boolean;
  onPlayFromPosition: () => void;
  isBlindfold: boolean;
}

const GUIDANCE_OPTIONS: Array<{ value: Guidance; label: string; hint: string }> = [
  { value: 'none', label: 'Off', hint: 'No arrows, no comments' },
  { value: 'semi-learn', label: 'Semi', hint: 'Arrow until you have played the move correctly once' },
  { value: 'learn', label: 'Learn', hint: 'Arrow and comments always; nothing is recorded' },
];

export function SessionMenu({
  visible, onClose, guidance, onChangeGuidance,
  inAlternatives, alternativesDisabled, onAlternatives, onResume, onDeleteLine,
  playDisabled, onPlayFromPosition, isBlindfold,
}: SessionMenuProps) {
  const styles = useStyles();
  const colors = useColors();
  const voice = useStore(s => s.voice);
  const saveVoice = useStore(s => s.saveVoice);
  const soundMuted = useStore(s => s.lineSoundMuted);
  const setSoundMuted = useStore(s => s.setLineSoundMuted);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose}>
        <View style={styles.sheet} onStartShouldSetResponder={() => true}>
          <Text style={styles.sectionTitle}>Hints</Text>
          <View style={styles.segmented}>
            {GUIDANCE_OPTIONS.map(opt => (
              <ProTouchable
                key={opt.value}
                feature="semiLearn"
                locked={opt.value === 'semi-learn' ? undefined : false}
                beforePaywall={onClose}
                onPress={() => onChangeGuidance(opt.value)}
                style={[styles.segment, guidance === opt.value && styles.segmentActive]}
              >
                <ProLabel
                  feature="semiLearn"
                  locked={opt.value === 'semi-learn' ? undefined : false}
                  style={styles.segmentText}
                >
                  {opt.label}
                </ProLabel>
              </ProTouchable>
            ))}
          </View>
          <Text style={styles.hint}>{GUIDANCE_OPTIONS.find(o => o.value === guidance)?.hint}</Text>

          {isBlindfold && voiceAvailable && (
            <View style={styles.switchRow}>
              <Text style={styles.actionText}>Speech speed</Text>
              <SpeechSpeed rate={voice.rate} onChange={rate => saveVoice({ ...voice, rate })} />
            </View>
          )}

          <View style={styles.switchRow}>
            <Text style={styles.actionText}>Line complete sound</Text>
            <Switch
              value={!soundMuted}
              onValueChange={on => void setSoundMuted(!on)}
              trackColor={{ false: colors.control, true: colors.accent }}
              thumbColor={colors.onFill}
            />
          </View>

          <ProTouchable
            feature="alternatives"
            locked={inAlternatives ? false : undefined}
            beforePaywall={onClose}
            style={[styles.action, alternativesDisabled && !inAlternatives && styles.actionDisabled]}
            disabled={alternativesDisabled && !inAlternatives}
            onPress={() => {
              onClose();
              (inAlternatives ? onResume : onAlternatives)();
            }}
          >
            <ProLabel feature="alternatives" locked={inAlternatives ? false : undefined} style={styles.actionText}>
              {inAlternatives ? 'Resume Line' : 'Alternatives'}
            </ProLabel>
            <Text style={styles.hint}>
              {inAlternatives
                ? 'Go back to the line you were drilling'
                : 'Drill the other replies to the move before this one'}
            </Text>
          </ProTouchable>

          {!inAlternatives && (
            <TouchableOpacity style={styles.action} onPress={() => { onClose(); onDeleteLine(); }}>
              <Text style={styles.actionText}>Delete Line</Text>
              <Text style={styles.hint}>Remove this line’s training history</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[styles.play, playDisabled && styles.actionDisabled]}
            disabled={playDisabled}
            onPress={() => { onClose(); onPlayFromPosition(); }}
          >
            <Icon name="play" color={colors.textSecondary} size={14} />
            <Text style={styles.playText}>Play from position</Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

const useStyles = createStyles(colors => ({
  backdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: 'center', alignItems: 'center' },
  sheet: { width: 320, maxWidth: '90%', backgroundColor: colors.background, borderRadius: 12, padding: 16 },
  sectionTitle: { color: colors.text, fontSize: 14, fontWeight: '700', marginBottom: 8 },
  segmented: { flexDirection: 'row', gap: 6 },
  segment: { flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: colors.surfaceRaised, alignItems: 'center' },
  segmentActive: { backgroundColor: colors.accentMuted },
  segmentText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  hint: { color: colors.textSecondary, fontSize: 12, marginTop: 6 },
  action: { marginTop: 16, padding: 12, borderRadius: 8, backgroundColor: colors.control },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 },
  play: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, marginTop: 14, paddingVertical: 6 },
  playText: { color: colors.textSecondary, fontSize: 13, fontWeight: '600' },
  actionDisabled: { opacity: 0.4 },
  actionText: { color: colors.text, fontSize: 14, fontWeight: '600' },
}));

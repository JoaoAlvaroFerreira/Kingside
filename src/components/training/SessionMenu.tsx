import React from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, Switch } from 'react-native';
import { useStore } from '@store';
import { Guidance } from '@types';
import { SpeechSpeed } from '@components/chess/BlindfoldBoard/BlindfoldPanel';
import { voiceAvailable } from '@services/speech/voice';
import { ProLabel, ProTouchable } from '@components/tiers/ProLock';
import { colors } from '@/theme';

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
              trackColor={{ false: '#444', true: colors.accent }}
              thumbColor="#fff"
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

          <TouchableOpacity
            style={[styles.action, playDisabled && styles.actionDisabled]}
            disabled={playDisabled}
            onPress={() => { onClose(); onPlayFromPosition(); }}
          >
            <Text style={styles.actionText}>Play from position</Text>
            <Text style={styles.hint}>Play on against the computer, then come back to this line</Text>
          </TouchableOpacity>

          {!inAlternatives && (
            <TouchableOpacity style={styles.action} onPress={() => { onClose(); onDeleteLine(); }}>
              <Text style={styles.actionText}>Delete Line</Text>
              <Text style={styles.hint}>Remove this line’s training history</Text>
            </TouchableOpacity>
          )}
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center' },
  sheet: { width: 320, maxWidth: '90%', backgroundColor: '#1e1e1e', borderRadius: 8, padding: 16 },
  sectionTitle: { color: '#fff', fontSize: 14, fontWeight: '700', marginBottom: 8 },
  segmented: { flexDirection: 'row', gap: 6 },
  segment: { flex: 1, paddingVertical: 8, borderRadius: 4, backgroundColor: '#333', alignItems: 'center' },
  segmentActive: { backgroundColor: colors.accentMuted },
  segmentText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  hint: { color: '#aaa', fontSize: 12, marginTop: 6 },
  action: { marginTop: 16, padding: 12, borderRadius: 4, backgroundColor: '#455a64' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 },
  actionDisabled: { opacity: 0.4 },
  actionText: { color: '#fff', fontSize: 14, fontWeight: '600' },
});

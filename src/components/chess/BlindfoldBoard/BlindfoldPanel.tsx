import React from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Announcement } from '@services/blindfold/announcement';
import { stopSpeaking, voiceAvailable } from '@services/speech/voice';
import { VOICE_RATES } from '@services/speech/voiceSettings';
import { Blindfold } from '@hooks/useBlindfold';
import { useStore } from '@store';
import { colors } from '@/theme';

interface BlindfoldPanelProps {
  blindfold: Blindfold;
  /** What was last said, which stays readable. */
  announcement: Announcement;
  /** Every move up to here, as speech. */
  soFar: string;
  /** Whether it is the user's turn to answer. */
  canMove: boolean;
}

/** Stands in for the pieces: what was played, and how to answer or look. */
export function BlindfoldPanel({ blindfold, announcement, soFar, canMove }: BlindfoldPanelProps) {
  const settings = useStore(s => s.blindfold);
  const save = useStore(s => s.saveBlindfold);
  const { listening, note, choices } = blindfold;

  return (
    <View style={styles.panel}>
      <Text style={styles.announcement}>{announcement.text}</Text>
      {note && <Text style={styles.note}>{note}{choices.length > 0 && '…'}</Text>}
      {choices.length > 0 && (
        <View style={styles.row}>
          {choices.map(san => (
            <TouchableOpacity key={san} style={styles.choice} onPress={() => blindfold.playSan(san)}>
              <Text style={styles.buttonText}>{san}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      <View style={styles.row}>
        {voiceAvailable && (
          <TouchableOpacity
            style={[styles.button, styles.mic, listening && styles.micOn, !canMove && styles.off]}
            disabled={!canMove}
            onPress={blindfold.toggleListening}
          >
            <Text style={styles.buttonText}>{listening ? 'Listening…' : '🎤 Say a move'}</Text>
          </TouchableOpacity>
        )}
        <PeekButton onPeek={blindfold.setPeeking} />
      </View>
      <View style={styles.row}>
        {voiceAvailable && (
          <Toggle label="Voice" on={settings.speakMoves} onChange={speakMoves => {
            void save({ speakMoves });
            if (!speakMoves) stopSpeaking();
          }} />
        )}
        <Toggle label="Move list" on={settings.showMoves} onChange={showMoves => save({ showMoves })} />
        {voiceAvailable && settings.speakMoves && <>
          <Repeat label="Repeat last" speech={announcement.speech} onSay={blindfold.say} />
          <Repeat label="Repeat all" speech={soFar} onSay={blindfold.say} />
        </>}
      </View>
    </View>
  );
}

function Repeat({ label, speech, onSay }: { label: string; speech: string; onSay: (speech: string) => void }) {
  return (
    <TouchableOpacity style={[styles.toggle, !speech && styles.off]} disabled={!speech} onPress={() => onSay(speech)}>
      <Text style={styles.toggleText}>{label}</Text>
    </TouchableOpacity>
  );
}

export function SpeechSpeed({ rate, onChange }: { rate: number; onChange: (rate: number) => void }) {
  return (
    <View style={styles.row}>
      {VOICE_RATES.map(option => (
        <Toggle
          key={option.label}
          label={option.label}
          on={option.rate === rate}
          onChange={() => onChange(option.rate)}
        />
      ))}
    </View>
  );
}

export function PeekButton({ onPeek }: { onPeek: (peeking: boolean) => void }) {
  return (
    <Pressable style={styles.button} onPressIn={() => onPeek(true)} onPressOut={() => onPeek(false)}>
      <Text style={styles.buttonText}>Hold: see pieces</Text>
    </Pressable>
  );
}

export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <TouchableOpacity
      style={[styles.toggle, on && styles.toggleOn]}
      onPress={() => onChange(!on)}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
    >
      <Text style={styles.toggleText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 8 },
  announcement: { color: '#fff', fontSize: 18, fontWeight: '600' },
  note: { color: '#ffb74d', fontSize: 14 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { flex: 1, backgroundColor: '#455a64', borderRadius: 6, paddingVertical: 12, alignItems: 'center' },
  buttonText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  mic: { backgroundColor: colors.accentMuted },
  micOn: { backgroundColor: '#d32f2f' },
  choice: { backgroundColor: '#388e3c', borderRadius: 6, paddingVertical: 10, paddingHorizontal: 18 },
  off: { opacity: 0.4 },
  toggle: {
    borderWidth: 1, borderColor: '#555', borderRadius: 14, paddingVertical: 5, paddingHorizontal: 12,
  },
  toggleOn: { backgroundColor: colors.accentTint, borderColor: colors.accent },
  toggleText: { color: '#e0e0e0', fontSize: 13 },
});

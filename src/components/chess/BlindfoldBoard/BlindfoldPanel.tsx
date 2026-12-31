import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Announcement } from '@services/blindfold/announcement';
import { stopSpeaking, voiceAvailable } from '@services/speech/voice';
import { VOICE_RATES } from '@services/speech/voiceSettings';
import { Blindfold } from '@hooks/useBlindfold';
import { useStore } from '@store';
import { Icon } from '@components/Icon';
import { createStyles, useColors } from '@/theme';

interface BlindfoldPanelProps {
  blindfold: Blindfold;
  /** What was last said, which stays readable. */
  announcement: Announcement;
  /** Every move up to here, as speech. */
  soFar: string;
}

/** Stands in for the pieces: what was played, and how to answer or look. */
export function BlindfoldPanel({ blindfold, announcement, soFar }: BlindfoldPanelProps) {
  const styles = useStyles();
  const colors = useColors();
  const settings = useStore(s => s.blindfold);
  const save = useStore(s => s.saveBlindfold);
  const { micOn, listening, note, choices } = blindfold;

  return (
    <View style={styles.panel}>
      <Text style={styles.announcement}>{announcement.text}</Text>
      {note && <Text style={styles.note}>{note}{choices.length > 0 && '…'}</Text>}
      {choices.length > 0 && (
        <View style={styles.row}>
          {choices.map(san => (
            <TouchableOpacity key={san} style={styles.choice} onPress={() => blindfold.playSan(san)}>
              <Text style={[styles.buttonText, styles.onFill]}>{san}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      <View style={styles.row}>
        {voiceAvailable && (
          <TouchableOpacity
            style={[styles.button, styles.mic, micOn && styles.micOn]}
            onPress={blindfold.toggleMic}
            accessibilityRole="switch"
            accessibilityState={{ checked: micOn }}
          >
            <Icon name="mic" color={micOn ? colors.onFill : colors.text} size={18} />
            <Text style={[styles.buttonText, micOn && styles.onFill]}>
              {listening ? 'Listening…' : micOn ? 'Microphone on' : 'Microphone'}
            </Text>
          </TouchableOpacity>
        )}
        <PeekButton peeking={blindfold.peeking} onPeek={blindfold.setPeeking} />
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
  const styles = useStyles();
  return (
    <TouchableOpacity style={[styles.toggle, !speech && styles.off]} disabled={!speech} onPress={() => onSay(speech)}>
      <Text style={styles.toggleText}>{label}</Text>
    </TouchableOpacity>
  );
}

export function SpeechSpeed({ rate, onChange }: { rate: number; onChange: (rate: number) => void }) {
  const styles = useStyles();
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

export function PeekButton({ peeking, onPeek }: { peeking: boolean; onPeek: (peeking: boolean) => void }) {
  const styles = useStyles();
  return (
    <TouchableOpacity style={styles.button} onPress={() => onPeek(!peeking)}>
      <Text style={styles.buttonText}>{peeking ? 'Hide pieces' : 'Show pieces'}</Text>
    </TouchableOpacity>
  );
}

export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  const styles = useStyles();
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

const useStyles = createStyles(colors => ({
  panel: { gap: 8 },
  announcement: { color: colors.text, fontSize: 18, fontWeight: '600' },
  note: { color: colors.warningText, fontSize: 14 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { flex: 1, backgroundColor: colors.control, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  buttonText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  onFill: { color: colors.onFill },
  mic: { flexDirection: 'row', justifyContent: 'center', gap: 6, backgroundColor: colors.accentMuted },
  micOn: { backgroundColor: colors.danger },
  choice: { backgroundColor: colors.success, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 18 },
  off: { opacity: 0.4 },
  toggle: {
    borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingVertical: 5, paddingHorizontal: 12,
  },
  toggleOn: { backgroundColor: colors.accentTint, borderColor: colors.accent },
  toggleText: { color: colors.text, fontSize: 13 },
}));

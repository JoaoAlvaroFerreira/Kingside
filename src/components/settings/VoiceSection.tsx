import React, { useEffect, useState } from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { Chess } from 'chess.js';
import { useStore } from '@store';
import { MIC_TEST_FEN, MIC_TEST_MOVES } from '@services/speech/micTest';
import { matchSpokenMove, spokenMove } from '@services/speech/spokenMove';
import {
  listen, listVoices, mayListen, speak, stopListening, stopSpeaking, voiceAvailable,
} from '@services/speech/voice';
import { PhoneVoice } from '@services/speech/distinctVoices';
import { VOICE_RATES, VoiceSettings } from '@services/speech/voiceSettings';
import { createStyles, useColors } from '@/theme';

const SAMPLE = ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Bg5', 'e6', 'f4', 'Nbd7', 'Qf3', 'Qc7', 'O-O-O']
  .map(spokenMove).join(', ');

const ACCENTS: Record<string, string> = {
  AU: 'Australian', GB: 'British', IN: 'Indian', NG: 'Nigerian', US: 'American',
};

const LEGAL = new Chess(MIC_TEST_FEN).moves();
const HINTS = LEGAL.map(spokenMove);

/** Takes effect as it is changed, unlike the settings behind the Save button. */
export function VoiceSection() {
  const styles = useStyles();
  const voice = useStore(s => s.voice);
  const save = useStore(s => s.saveVoice);
  const [voices, setVoices] = useState<PhoneVoice[] | null>(null);

  useEffect(() => {
    if (!voiceAvailable) return;
    listVoices(useStore.getState().voice.name).then(setVoices).catch(() => setVoices([]));
    return () => { stopSpeaking(); stopListening(); };
  }, []);

  if (!voiceAvailable) return null;

  const play = (settings: VoiceSettings) =>
    speak(SAMPLE, settings).catch(() => Alert.alert('No voice', 'Android could not read this aloud.'));

  const choose = (settings: VoiceSettings) => {
    void save(settings);
    void play(settings);
  };

  const accents = [...new Set(voices?.map(v => v.country))];

  return (
    <View style={styles.section}>
      <Text style={styles.title}>Voice</Text>
      <Text style={styles.hint}>
        Used for blindfold training and play. Tap a voice to hear it read an opening. These are the voices installed on your phone; Android settings can add more.
      </Text>

      {!voices && <Text style={styles.label}>Listening to the voices on this phone…</Text>}
      {voices?.length === 0 && <Text style={styles.label}>No English voices found on this phone.</Text>}
      {accents.map(country => (
        <View key={country}>
          <Text style={styles.label}>{ACCENTS[country] ?? (country || 'Other')}</Text>
          <View style={styles.chips}>
            {voices!.filter(v => v.country === country).map((v, i) => (
              <Chip
                key={v.name}
                label={`${i + 1}`}
                description={`${ACCENTS[country] ?? country} voice ${i + 1}`}
                selected={voice.name === v.name}
                onPress={() => choose({ ...voice, name: v.name })}
              />
            ))}
          </View>
        </View>
      ))}

      <Text style={styles.label}>Speed</Text>
      <View style={styles.chips}>
        {VOICE_RATES.map(({ label, rate }) => (
          <Chip key={label} label={label} selected={voice.rate === rate} onPress={() => choose({ ...voice, rate })} />
        ))}
        <Chip label="■ Stop" onPress={stopSpeaking} />
      </View>

      <MicrophoneTest />
    </View>
  );
}

interface Attempt { alternatives: string[]; onDevice: boolean; result: string; right: boolean }

function MicrophoneTest() {
  const styles = useStyles();
  const colors = useColors();
  const [index, setIndex] = useState(0);
  const [right, setRight] = useState(0);
  const [last, setLast] = useState<Attempt | null>(null);
  const [listening, setListening] = useState(false);
  const done = index === MIC_TEST_MOVES.length;
  const wanted = MIC_TEST_MOVES[index];

  const tryMove = async () => {
    if (listening) { stopListening(); return; }
    if (!(await mayListen())) {
      Alert.alert('Microphone is off', 'Allow the microphone for Chessfolio in Android settings to say moves.');
      return;
    }
    setListening(true);
    try {
      const { alternatives, onDevice } = await listen(HINTS);
      const { moves, guessed } = matchSpokenMove(alternatives, LEGAL);
      const ok = moves.length === 1 && moves[0] === wanted;
      setLast({
        alternatives, onDevice, right: ok,
        result: moves.length === 0 ? 'not a move' : moves.join(' or ') + (guessed ? ' (a guess)' : ''),
      });
      // Silence is not an attempt
      if (alternatives.length > 0) {
        if (ok) setRight(n => n + 1);
        setIndex(n => n + 1);
      }
    } catch (error: any) {
      Alert.alert('Could not listen', error?.message ?? 'Speech recognition failed.');
    } finally {
      setListening(false);
    }
  };

  const restart = () => { setIndex(0); setRight(0); setLast(null); };

  return (
    <View>
      <Text style={styles.label}>Microphone test</Text>
      <View style={styles.test}>
        <Text style={styles.prompt}>
          {done ? `${right} of ${MIC_TEST_MOVES.length} understood` : `Say “${spokenMove(wanted).toLowerCase()}”`}
        </Text>
        <TouchableOpacity
          style={[styles.mic, listening && styles.micOn]}
          onPress={done ? restart : tryMove}
          accessibilityLabel={done ? 'Test again' : listening ? 'Stop listening' : 'Say the move'}
        >
          <Text style={[styles.chipText, !listening && styles.micText]}>{done ? 'Again' : listening ? 'Listening…' : 'Speak'}</Text>
        </TouchableOpacity>
      </View>
      {!done && index > 0 && <Text style={styles.hint}>{right} of {index} understood so far</Text>}
      {last && (
        <Text style={[styles.hint, { color: last.right ? colors.successText : colors.warningText }]}>
          {last.alternatives.length === 0
            ? 'Heard nothing. Try again.'
            : `Heard: ${last.alternatives.map(a => `“${a}”`).join(', ')}\nTaken as: ${last.result}`}
          {!last.onDevice && '\nThis phone may send the recording to its speech service.'}
        </Text>
      )}
    </View>
  );
}

function Chip({ label, description, selected, onPress }: {
  label: string; description?: string; selected?: boolean; onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <TouchableOpacity
      style={[styles.chip, selected && styles.chipSelected]}
      onPress={onPress}
      accessibilityLabel={description ?? label}
      accessibilityState={{ selected: Boolean(selected) }}
    >
      <Text style={styles.chipText}>{label}</Text>
    </TouchableOpacity>
  );
}

const useStyles = createStyles(colors => ({
  section: { marginBottom: 24 },
  title: { fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 6 },
  hint: { color: colors.textMuted, fontSize: 12, marginTop: 4 },
  label: { color: colors.text, fontSize: 14, marginTop: 14, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minWidth: 48,
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'transparent',
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  chipSelected: { borderColor: colors.accent },
  chipText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  test: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  prompt: { flex: 1, color: colors.text, fontSize: 15 },
  micText: { color: colors.onAccent },
  mic: { backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16 },
  micOn: { backgroundColor: colors.danger },
}));

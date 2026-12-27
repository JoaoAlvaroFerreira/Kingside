import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { DEFAULT_OPPONENT_NAME, toUserGame } from '@services/games/myGame';
import { gameResult } from '@services/play/gameResult';
import { useStore } from '@store';
import { RepertoireColor } from '@types';
import { colors } from '@/theme';

const SIDES = [{ value: 'white', label: 'White' }, { value: 'black', label: 'Black' }] as const;
const RESULTS = [
  { value: '1-0', label: '1-0' },
  { value: '1/2-1/2', label: '½-½' },
  { value: '0-1', label: '0-1' },
  { value: '*', label: 'None' },
] as const;

interface AddGameModalProps {
  moves: string[];
  startFen: string;
  /** The side facing the user, which is most likely the one they played. */
  playedAs: RepertoireColor;
  onClose: () => void;
}

/** Asks for what the moves alone do not say, then puts them in My Games. */
export function AddGameModal({ moves, startFen, playedAs, onClose }: AddGameModalProps) {
  const addUserGames = useStore(s => s.addUserGames);
  const userName = useStore(s => s.userName);
  const [side, setSide] = useState<RepertoireColor>(playedAs);
  const [opponent, setOpponent] = useState('');
  const [result, setResult] = useState<string>(() => gameResult(startFen, moves)?.score ?? '*');
  const [saving, setSaving] = useState(false);

  const add = async () => {
    setSaving(true);
    try {
      await addUserGames([toUserGame({
        source: 'board', playedAs: side, userName, opponent: opponent.trim() || DEFAULT_OPPONENT_NAME, result, moves, startFen,
      })]);
      onClose();
      Alert.alert('Added', 'The game is in My Games.');
    } catch (error: any) {
      setSaving(false);
      Alert.alert('Could not add the game', error?.message ?? `${error}`);
    }
  };

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Add to My Games</Text>
          <Text style={styles.label}>You played</Text>
          <Choice options={SIDES} value={side} onChange={setSide} />
          <Text style={styles.label}>Opponent</Text>
          <TextInput
            style={styles.input}
            value={opponent}
            onChangeText={setOpponent}
            placeholder="Name (optional)"
            placeholderTextColor="#777"
            autoCorrect={false}
            autoCapitalize="words"
          />
          <Text style={styles.label}>Result</Text>
          <Choice options={RESULTS} value={result} onChange={setResult} />
          <View style={styles.footer}>
            <TouchableOpacity style={styles.button} onPress={onClose}>
              <Text style={styles.buttonText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.button, styles.add]} onPress={add} disabled={saving}>
              <Text style={styles.buttonText}>Add</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Choice<T extends string>({ options, value, onChange }: {
  options: ReadonlyArray<{ value: T; label: string }>; value: string; onChange: (value: T) => void;
}) {
  return (
    <View style={styles.row}>
      {options.map(option => (
        <TouchableOpacity
          key={option.value}
          style={[styles.option, option.value === value && styles.optionOn]}
          onPress={() => onChange(option.value)}
          accessibilityState={{ selected: option.value === value }}
        >
          <Text style={styles.buttonText}>{option.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center' },
  sheet: { width: 320, maxWidth: '90%', backgroundColor: '#2a2a2a', borderRadius: 10, padding: 16 },
  title: { color: '#fff', fontSize: 16, fontWeight: '700' },
  label: { color: '#aaa', fontSize: 12, marginTop: 12, marginBottom: 6 },
  row: { flexDirection: 'row', gap: 6 },
  option: { flex: 1, paddingVertical: 9, borderRadius: 6, backgroundColor: '#3a3a3a', alignItems: 'center' },
  optionOn: { backgroundColor: colors.accentMuted },
  input: {
    backgroundColor: '#1e1e1e', color: '#fff', borderRadius: 6, borderWidth: 1, borderColor: '#444',
    paddingHorizontal: 10, paddingVertical: 8, fontSize: 14,
  },
  footer: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 18 },
  button: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: 6, backgroundColor: '#3a3a3a' },
  add: { backgroundColor: colors.accentMuted },
  buttonText: { color: '#fff', fontSize: 14, fontWeight: '600' },
});

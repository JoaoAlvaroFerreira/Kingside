import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { DEFAULT_USER_NAME } from '@services/games/myGame';
import { useStore } from '@store';

/** Takes effect as it is typed, unlike the settings behind the Save button. */
export function UserNameSection() {
  const userName = useStore(s => s.userName);
  const save = useStore(s => s.saveUserName);

  return (
    <View style={styles.section}>
      <Text style={styles.title}>My Games</Text>
      <Text style={styles.label}>User name for PGN imports:</Text>
      <TextInput
        style={styles.input}
        value={userName}
        onChangeText={save}
        placeholder={DEFAULT_USER_NAME}
        placeholderTextColor="#777"
        autoCorrect={false}
        accessibilityLabel="User name for PGN imports"
      />
      <Text style={styles.hint}>
        Also used for games you add from the Analysis Board or after playing Maia. Names already in
        a PGN are kept.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 24 },
  title: { fontSize: 16, fontWeight: '700', color: '#fff', marginBottom: 10 },
  label: { color: '#fff', fontSize: 14, marginBottom: 6 },
  input: {
    backgroundColor: '#1e1e1e', color: '#fff', borderRadius: 6, borderWidth: 1, borderColor: '#444',
    paddingHorizontal: 10, paddingVertical: 8, fontSize: 14,
  },
  hint: { color: '#888', fontSize: 12, marginTop: 6 },
});

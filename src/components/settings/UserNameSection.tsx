import React from 'react';
import { Text, TextInput, View } from 'react-native';
import { DEFAULT_USER_NAME } from '@services/games/myGame';
import { useStore } from '@store';
import { createStyles, useColors } from '@/theme';

/** Takes effect as it is typed, unlike the settings behind the Save button. */
export function UserNameSection() {
  const styles = useStyles();
  const colors = useColors();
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
        placeholderTextColor={colors.textMuted}
        autoCorrect={false}
        accessibilityLabel="User name for PGN imports"
      />
    </View>
  );
}

const useStyles = createStyles(colors => ({
  section: { marginBottom: 24 },
  title: { fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 10 },
  label: { color: colors.text, fontSize: 14, marginBottom: 6 },
  input: {
    backgroundColor: colors.background, color: colors.text, borderRadius: 10, borderWidth: 1, borderColor: colors.border,
    paddingHorizontal: 10, paddingVertical: 8, fontSize: 14,
  },
}));

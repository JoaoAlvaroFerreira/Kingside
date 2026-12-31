import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useStore } from '@store';
import { createStyles, ThemeMode } from '@/theme';

const MODES: Array<{ value: ThemeMode; label: string }> = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export function ThemeSection() {
  const styles = useStyles();
  const mode = useStore(s => s.themeMode);
  const setMode = useStore(s => s.setThemeMode);

  return (
    <View style={styles.section}>
      <Text style={styles.title}>Appearance</Text>
      <View style={styles.row}>
        {MODES.map(({ value, label }) => (
          <TouchableOpacity
            key={value}
            style={[styles.option, mode === value && styles.selected]}
            onPress={() => void setMode(value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: mode === value }}
          >
            <Text style={[styles.text, mode === value && styles.selectedText]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const useStyles = createStyles(colors => ({
  section: { marginBottom: 24 },
  title: { fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 12 },
  row: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: 10, padding: 4 },
  option: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 8 },
  selected: { backgroundColor: colors.accent },
  text: { color: colors.textSecondary, fontSize: 14, fontWeight: '600' },
  selectedText: { color: colors.onAccent },
}));

import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useStore } from '@store';
import {
  BOARD_COLOR_PRESETS,
  isHexColor,
  PIECE_SETS,
  PIECE_SET_SVGS,
  PieceSetId,
} from '@components/chess/boardTheme';
import { colors } from '@/theme';

const PREVIEW_PIECES = ['bR', 'bN', 'bB', 'bQ', 'bK', 'wP', 'wN', 'wK'];

export function BoardAppearanceSection() {
  const theme = useStore(s => s.boardTheme);
  const setBoardTheme = useStore(s => s.setBoardTheme);
  // Typed text can be half a colour; only a complete one reaches the board
  const [lightText, setLightText] = useState(theme.light);
  const [darkText, setDarkText] = useState(theme.dark);

  const pickPieceSet = (pieceSet: PieceSetId) => void setBoardTheme({ ...theme, pieceSet });

  const pickColors = (light: string, dark: string) => {
    setLightText(light);
    setDarkText(dark);
    void setBoardTheme({ ...theme, light, dark });
  };

  const editColor = (key: 'light' | 'dark', text: string) => {
    (key === 'light' ? setLightText : setDarkText)(text);
    if (isHexColor(text)) void setBoardTheme({ ...theme, [key]: text.trim() });
  };

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Board & Pieces</Text>

      <View style={styles.preview}>
        {PREVIEW_PIECES.map((piece, i) => (
          <View
            key={piece + i}
            style={[styles.previewSquare, { backgroundColor: i % 2 === 0 ? theme.light : theme.dark }]}
          >
            <SvgXml xml={PIECE_SET_SVGS[theme.pieceSet][piece]} width="90%" height="90%" />
          </View>
        ))}
      </View>

      <Text style={styles.label}>Pieces</Text>
      <View style={styles.chipRow}>
        {PIECE_SETS.map(set => (
          <TouchableOpacity
            key={set.id}
            style={[styles.chip, theme.pieceSet === set.id && styles.chipSelected]}
            onPress={() => pickPieceSet(set.id)}
            accessibilityLabel={`${set.label} pieces`}
          >
            <View style={[styles.chipSquare, { backgroundColor: theme.light }]}>
              <SvgXml xml={PIECE_SET_SVGS[set.id].wN} width="100%" height="100%" />
            </View>
            <Text style={styles.chipText}>{set.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.label}>Board colours</Text>
      <View style={styles.chipRow}>
        {BOARD_COLOR_PRESETS.map(preset => {
          const selected = preset.light === theme.light && preset.dark === theme.dark;
          return (
            <TouchableOpacity
              key={preset.id}
              style={[styles.chip, selected && styles.chipSelected]}
              onPress={() => pickColors(preset.light, preset.dark)}
              accessibilityLabel={preset.label}
            >
              <View style={styles.swatch}>
                <View style={[styles.swatchHalf, { backgroundColor: preset.light }]} />
                <View style={[styles.swatchHalf, { backgroundColor: preset.dark }]} />
              </View>
              <Text style={styles.chipText}>{preset.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={styles.customRow}>
        <View style={styles.customField}>
          <Text style={styles.hint}>Light squares</Text>
          <TextInput
            style={[styles.input, !isHexColor(lightText) && styles.inputInvalid]}
            value={lightText}
            onChangeText={text => editColor('light', text)}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={7}
            placeholder="#f0d9b5"
            placeholderTextColor="#666"
          />
        </View>
        <View style={styles.customField}>
          <Text style={styles.hint}>Dark squares</Text>
          <TextInput
            style={[styles.input, !isHexColor(darkText) && styles.inputInvalid]}
            value={darkText}
            onChangeText={text => editColor('dark', text)}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={7}
            placeholder="#b58863"
            placeholderTextColor="#666"
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 24 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#fff', marginBottom: 12 },
  label: { color: '#ddd', fontSize: 14, fontWeight: '600', marginTop: 12, marginBottom: 8 },
  hint: { color: '#888', fontSize: 12, marginBottom: 4 },
  preview: { flexDirection: 'row', borderRadius: 6, overflow: 'hidden' },
  previewSquare: { flex: 1, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    width: 92,
    alignItems: 'center',
    backgroundColor: '#1c1c1e',
    borderRadius: 8,
    borderWidth: 2,
    borderColor: 'transparent',
    padding: 6,
  },
  chipSelected: { borderColor: colors.accent },
  chipSquare: { width: 48, height: 48, borderRadius: 4 },
  chipText: { color: '#ddd', fontSize: 11, marginTop: 4, textAlign: 'center' },
  swatch: { flexDirection: 'row', width: 48, height: 48, borderRadius: 4, overflow: 'hidden' },
  swatchHalf: { flex: 1 },
  customRow: { flexDirection: 'row', gap: 12, marginTop: 14 },
  customField: { flex: 1 },
  input: {
    backgroundColor: '#1c1c1e',
    color: '#fff',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#333',
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
  },
  inputInvalid: { borderColor: '#c0392b' },
});

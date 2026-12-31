import React from 'react';
import { View, Text, TouchableOpacity, Linking } from 'react-native';
import Constants from 'expo-constants';
import { PIECE_SETS } from '@components/chess/boardTheme';
import { createStyles } from '@/theme';

const SOURCE_URL = 'https://github.com/JoaoAlvaroFerreira/Kingside';

const CREDITS = [
  {
    name: 'Chessfolio source code',
    licence: 'GNU General Public License v3 or later',
    url: SOURCE_URL,
  },
  {
    name: 'Stockfish chess engine',
    licence: 'GNU General Public License v3',
    url: 'https://github.com/official-stockfish/Stockfish',
  },
  {
    name: 'Maia-3 human-like chess model, by CSSLab, University of Toronto',
    licence: 'GNU Affero General Public License v3',
    url: 'https://github.com/CSSLab/maia3',
  },
  ...PIECE_SETS.map(({ credit, licence, url }) => ({ name: credit, licence, url })),
  {
    name: 'Opening names from lichess-org/chess-openings',
    licence: 'CC0',
    url: 'https://github.com/lichess-org/chess-openings',
  },
  {
    name: 'chess.js, by Jeff Hlywa',
    licence: 'BSD 2-Clause',
    url: 'https://github.com/jhlywa/chess.js',
  },
];

const PRIVACY_POLICY = 'https://joaoalvaroferreira.github.io/Kingside/privacy.html';

export function AboutSection() {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <Text style={styles.title}>About</Text>
      <Text style={styles.version}>Chessfolio {Constants.expoConfig?.version}</Text>
      <TouchableOpacity
        style={styles.credit}
        onPress={() => void Linking.openURL(PRIVACY_POLICY)}
        accessibilityRole="link"
      >
        <Text style={styles.name}>Privacy policy</Text>
      </TouchableOpacity>
      {CREDITS.map(credit => (
        <TouchableOpacity
          key={credit.name}
          style={styles.credit}
          onPress={() => void Linking.openURL(credit.url)}
          accessibilityRole="link"
        >
          <Text style={styles.name}>{credit.name}</Text>
          <Text style={styles.licence}>{credit.licence}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const useStyles = createStyles(colors => ({
  section: { marginBottom: 16 },
  title: { fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 6 },
  version: { color: colors.textMuted, fontSize: 13, marginBottom: 8 },
  credit: { backgroundColor: colors.surface, borderRadius: 12, padding: 12, marginBottom: 8 },
  name: { color: colors.text, fontSize: 14, marginBottom: 2 },
  licence: { color: colors.textMuted, fontSize: 12 },
}));

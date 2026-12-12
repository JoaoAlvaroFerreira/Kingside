import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Linking } from 'react-native';
import Constants from 'expo-constants';

const SOURCE_URL = 'https://github.com/JoaoAlvaroFerreira/Kingside';

const CREDITS = [
  {
    name: 'Kingside source code',
    licence: 'GNU General Public License v3 or later',
    url: SOURCE_URL,
  },
  {
    name: 'Stockfish chess engine',
    licence: 'GNU General Public License v3',
    url: 'https://github.com/official-stockfish/Stockfish',
  },
  {
    name: 'cburnett chess pieces, by Colin M.L. Burnett',
    licence: 'GPL v2 or later',
    url: 'https://github.com/lichess-org/lila/tree/master/public/piece/cburnett',
  },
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

export function AboutSection() {
  return (
    <View style={styles.section}>
      <Text style={styles.title}>About</Text>
      <Text style={styles.version}>Kingside {Constants.expoConfig?.version}</Text>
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

const styles = StyleSheet.create({
  section: { marginBottom: 16 },
  title: { fontSize: 16, fontWeight: '700', color: '#fff', marginBottom: 6 },
  version: { color: '#888', fontSize: 13, marginBottom: 8 },
  credit: { backgroundColor: '#1c1c1e', borderRadius: 8, padding: 12, marginBottom: 8 },
  name: { color: '#fff', fontSize: 14, marginBottom: 2 },
  licence: { color: '#888', fontSize: 12 },
});

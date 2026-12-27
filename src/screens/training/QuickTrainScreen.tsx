import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { useStore } from '@store';
import { rankQuickTrainOptions, QuickTrainOption } from '@services/training/quickTrain';
import { colors } from '@/theme';

interface QuickTrainScreenProps {
  navigation: any;
}

function describe({ due, struggling, untouched }: QuickTrainOption): string {
  if (untouched) return 'New — never drilled';
  const parts = [
    due > 0 && `${due} due`,
    struggling > 0 && `${struggling} struggling`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : 'Up to date';
}

export default function QuickTrainScreen({ navigation }: QuickTrainScreenProps) {
  const repertoires = useStore(s => s.repertoires);
  const lineStats = useStore(s => s.lineStats);

  const options = useMemo(
    () => rankQuickTrainOptions(repertoires, lineStats, new Date()),
    [repertoires, lineStats]
  );

  const start = (option: QuickTrainOption) =>
    navigation.navigate('TrainingSession', {
      repertoireId: option.repertoire.id,
      selection: { kind: 'recommended' },
      order: 'depth-first',
      guidance: 'none',
    });

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Quick Train</Text>
      <Text style={styles.subtitle}>
        Jump straight into the lines that need you most. Only active repertoires are listed.
      </Text>

      {options.length === 0 && (
        <Text style={styles.empty}>
          No active repertoires. Import one, or switch one on under Repertoire.
        </Text>
      )}

      {options.map((option, index) => (
        <TouchableOpacity
          key={option.repertoire.id}
          style={[styles.row, index === 0 && styles.suggested]}
          onPress={() => start(option)}
          activeOpacity={0.7}
        >
          <View style={styles.rowText}>
            <Text style={styles.name}>{option.repertoire.name}</Text>
            <Text style={styles.detail}>
              {option.repertoire.color === 'white' ? 'White' : 'Black'} · {describe(option)}
            </Text>
          </View>
          <Text style={styles.go}>{index === 0 ? 'Start ▶' : '▶'}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1e1e1e' },
  content: { padding: 20 },
  title: { fontSize: 24, fontWeight: 'bold', color: '#fff', marginBottom: 8 },
  subtitle: { color: '#aaa', fontSize: 14, marginBottom: 20 },
  empty: { color: '#888', fontSize: 14, fontStyle: 'italic' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2c2c2c',
    borderRadius: 10,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  suggested: { borderColor: colors.accent },
  rowText: { flex: 1 },
  name: { color: '#fff', fontSize: 17, fontWeight: '600' },
  detail: { color: '#aaa', fontSize: 13, marginTop: 4 },
  go: { color: colors.accent, fontSize: 15, fontWeight: '600', marginLeft: 12 },
});

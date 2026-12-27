import React from 'react';
import { StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useStore } from '@store';
import { MAIA_LEVELS } from '@services/play/maia';
import { colors } from '@/theme';

/** Takes effect as it is changed, unlike the settings behind the Save button. */
export function ComputerOpponentSection() {
  const computer = useStore(s => s.computerOpponent);
  const save = useStore(s => s.saveComputerOpponent);

  return (
    <View style={styles.section}>
      <Text style={styles.title}>Play Against the Computer</Text>
      <Text style={styles.hint}>
        Maia plays like a person of the rating you pick, typical mistakes included. These are
        Lichess ratings.
      </Text>
      <View style={styles.levels}>
        {MAIA_LEVELS.map(elo => (
          <TouchableOpacity
            key={elo}
            style={[styles.level, computer.elo === elo && styles.levelSelected]}
            onPress={() => save({ ...computer, elo })}
            accessibilityLabel={`Maia ${elo}`}
            accessibilityState={{ selected: computer.elo === elo }}
          >
            <Text style={styles.levelText}>{elo}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.row}>
        <View style={styles.label}>
          <Text style={styles.labelText}>Follow master games</Text>
          <Text style={styles.hint}>
            While your master games and books know the position, the computer picks from their
            most played moves. After that, Maia plays.
          </Text>
        </View>
        <Switch
          value={computer.followMasters}
          onValueChange={followMasters => save({ ...computer, followMasters })}
          trackColor={{ false: '#444', true: colors.accent }}
          thumbColor={computer.followMasters ? '#fff' : '#bbb'}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 24 },
  title: { fontSize: 16, fontWeight: '700', color: '#fff', marginBottom: 6 },
  hint: { color: '#888', fontSize: 12 },
  levels: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 12 },
  level: {
    width: '22%',
    alignItems: 'center',
    backgroundColor: '#1c1c1e',
    borderRadius: 8,
    borderWidth: 2,
    borderColor: 'transparent',
    paddingVertical: 10,
  },
  levelSelected: { borderColor: colors.accent },
  levelText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  label: { flex: 1 },
  labelText: { color: '#fff', fontSize: 14, marginBottom: 2 },
});

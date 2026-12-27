import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { Repertoire } from '@types';
import { colors } from '@/theme';

interface ImportDestinationProps {
  repertoires: Repertoire[];
  addToExisting: boolean;
  selectedId: string | null;
  onModeChange: (addToExisting: boolean) => void;
  onSelect: (id: string) => void;
  disabled?: boolean;
}

export function ImportDestination({
  repertoires,
  addToExisting,
  selectedId,
  onModeChange,
  onSelect,
  disabled,
}: ImportDestinationProps) {
  const [isOpen, setIsOpen] = useState(false);
  const selected = repertoires.find(r => r.id === selectedId);

  return (
    <View style={styles.container}>
      <View style={styles.modes}>
        <TouchableOpacity
          style={[styles.mode, !addToExisting && styles.active]}
          onPress={() => {
            setIsOpen(false);
            onModeChange(false);
          }}
          disabled={disabled}
        >
          <Text style={[styles.modeText, !addToExisting && styles.activeText]}>New repertoire</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.mode, addToExisting && styles.active]}
          onPress={() => {
            setIsOpen(open => !addToExisting || !open);
            onModeChange(true);
          }}
          disabled={disabled}
        >
          <Text style={[styles.modeText, addToExisting && styles.activeText]}>
            Add to existing repertoire {isOpen ? '▲' : '▼'}
          </Text>
        </TouchableOpacity>
      </View>

      {addToExisting && !isOpen && (
        <TouchableOpacity style={styles.row} onPress={() => setIsOpen(true)} disabled={disabled}>
          <Text style={styles.rowText} numberOfLines={1}>
            {selected ? selected.name : 'Choose a repertoire'}
          </Text>
        </TouchableOpacity>
      )}

      {addToExisting && isOpen && (
        <ScrollView style={styles.list} nestedScrollEnabled keyboardShouldPersistTaps="handled">
          {repertoires.map(repertoire => (
            <TouchableOpacity
              key={repertoire.id}
              style={[styles.row, repertoire.id === selectedId && styles.active]}
              onPress={() => {
                onSelect(repertoire.id);
                setIsOpen(false);
              }}
              disabled={disabled}
            >
              <Text style={[styles.rowText, repertoire.id === selectedId && styles.activeText]} numberOfLines={1}>
                {repertoire.name}
              </Text>
              <Text style={[styles.rowMeta, repertoire.id === selectedId && styles.activeText]}>
                {repertoire.color === 'white' ? 'White' : 'Black'}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 12,
  },
  modes: {
    flexDirection: 'row',
    gap: 12,
  },
  mode: {
    flex: 1,
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#3a3a3a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeText: {
    color: '#888',
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  active: {
    backgroundColor: colors.accent,
  },
  activeText: {
    color: colors.onAccent,
  },
  list: {
    maxHeight: 264,
    marginTop: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    marginTop: 4,
    borderRadius: 8,
    backgroundColor: '#3a3a3a',
  },
  rowText: {
    flex: 1,
    color: '#e0e0e0',
    fontSize: 15,
  },
  rowMeta: {
    color: '#888',
    fontSize: 12,
  },
});

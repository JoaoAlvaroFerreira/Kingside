/** What an import is about to save, with the chance to correct it first. */
import React, { useState } from 'react';
import { FlatList, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { RepertoireColor } from '@types';
import { DraftChapter, mergeSelected, moveChapter } from '@services/pgn/importDraft';

export interface DraftRepertoire {
  color: RepertoireColor;
  chapters: DraftChapter[];
}

interface Props {
  drafts: DraftRepertoire[];
  onChange: (index: number, chapters: DraftChapter[]) => void;
  /** Whether a chapter will be folded into one the repertoire already has. */
  joinsExisting: (chapter: DraftChapter) => boolean;
  /** Offered when the side can be chosen; `suggested` when the file points the other way. */
  onSwitchColor?: () => void;
  suggested?: RepertoireColor;
  isSaving: boolean;
  /** How much of the save is done, 0 to 1. */
  savedFraction: number;
  onSave: () => void;
  onDiscard: () => void;
}

type Row =
  | { kind: 'heading'; key: string; color: RepertoireColor; count: number; lines: number }
  | { kind: 'chapter'; key: string; draft: number; chapter: DraftChapter };

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;
const title = (color: RepertoireColor) => (color === 'white' ? 'White' : 'Black');

export function ImportPreview(props: Props) {
  const { drafts, onChange, suggested } = props;
  const [selected, setSelected] = useState(new Set<string>());
  const [renaming, setRenaming] = useState<string | null>(null);

  const rows: Row[] = drafts.flatMap((draft, index) => [
    {
      kind: 'heading' as const,
      key: `heading-${draft.color}`,
      color: draft.color,
      count: draft.chapters.length,
      lines: draft.chapters.reduce((sum, chapter) => sum + chapter.lines.length, 0),
    },
    ...draft.chapters.map(chapter => ({
      kind: 'chapter' as const, key: chapter.key, draft: index, chapter,
    })),
  ]);

  const toggle = (key: string) => {
    const next = new Set(selected);
    if (!next.delete(key)) next.add(key);
    setSelected(next);
  };

  const merge = () => {
    drafts.forEach((draft, index) => {
      const merged = mergeSelected(draft.chapters, selected);
      if (merged.length !== draft.chapters.length) onChange(index, merged);
    });
    setSelected(new Set());
  };

  const rename = (draft: number, key: string, name: string) =>
    onChange(draft, drafts[draft].chapters.map(c => (c.key === key ? { ...c, name } : c)));

  const renderRow = ({ item }: { item: Row }) => {
    if (item.kind === 'heading') {
      return (
        <Text style={styles.heading}>
          {title(item.color)}: {count(item.count, 'chapter')}, {count(item.lines, 'line')}
        </Text>
      );
    }
    const { chapter, draft } = item;
    const isSelected = selected.has(chapter.key);
    return (
      <View style={styles.row}>
        <TouchableOpacity
          style={[styles.checkbox, isSelected && styles.checkboxActive]}
          onPress={() => toggle(chapter.key)}
          accessibilityLabel={`Select ${chapter.name}`}
          hitSlop={8}
        >
          {isSelected && <Text style={styles.checkmark}>✓</Text>}
        </TouchableOpacity>
        <View style={styles.body}>
          {renaming === chapter.key ? (
            <TextInput
              style={styles.input}
              value={chapter.name}
              onChangeText={name => rename(draft, chapter.key, name)}
              onBlur={() => setRenaming(null)}
              autoFocus
              selectTextOnFocus
            />
          ) : (
            <TouchableOpacity onPress={() => setRenaming(chapter.key)}>
              <Text style={styles.name}>{chapter.name}</Text>
            </TouchableOpacity>
          )}
          <Text style={styles.detail}>
            {chapter.lines.length > 0 ? count(chapter.lines.length, 'line') : 'Reading only'}
            {props.joinsExisting(chapter) && ' · adds to existing chapter'}
          </Text>
        </View>
        {([[-1, '▲', 'up'], [1, '▼', 'down']] as const).map(([by, arrow, direction]) => (
          <TouchableOpacity
            key={direction}
            style={styles.arrow}
            onPress={() => onChange(draft, moveChapter(drafts[draft].chapters, chapter.key, by))}
            accessibilityLabel={`Move ${chapter.name} ${direction}`}
          >
            <Text style={styles.arrowText}>{arrow}</Text>
          </TouchableOpacity>
        ))}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <Text style={styles.hint}>Tap a name to rename it. Tick chapters to merge them.</Text>
      {props.onSwitchColor && (
        <TouchableOpacity
          style={[styles.colorBar, !!suggested && styles.warning]}
          onPress={props.onSwitchColor}
          disabled={props.isSaving}
        >
          <Text style={styles.colorText}>
            {suggested
              ? `This looks like a ${title(suggested)} repertoire. Tap to rebuild it as ${title(suggested)}.`
              : `Playing as ${title(drafts[0].color)}. Tap to change.`}
          </Text>
        </TouchableOpacity>
      )}
      <FlatList
        data={rows}
        renderItem={renderRow}
        extraData={[selected, renaming]}
        keyboardShouldPersistTaps="handled"
      />
      <View style={styles.footer}>
        <TouchableOpacity style={styles.button} onPress={props.onDiscard} disabled={props.isSaving}>
          <Text style={styles.buttonText}>Discard</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.button, selected.size < 2 && styles.disabled]}
          onPress={merge}
          disabled={selected.size < 2}
        >
          <Text style={styles.buttonText}>Merge ({selected.size})</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.button, styles.primary, props.isSaving && styles.disabled]}
          onPress={props.onSave}
          disabled={props.isSaving}
        >
          <Text style={styles.buttonText}>{props.isSaving ? `Saving… ${Math.round(props.savedFraction * 100)}%` : 'Save'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#2c2c2c' },
  hint: { color: '#999', fontSize: 13, padding: 12 },
  colorBar: { marginHorizontal: 12, marginBottom: 8, padding: 12, borderRadius: 8, backgroundColor: '#3a3a3a' },
  warning: { backgroundColor: '#6b4e00' },
  colorText: { color: '#e0e0e0' },
  heading: { color: '#e0e0e0', fontSize: 16, fontWeight: '600', padding: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#444',
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: '#666',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxActive: { backgroundColor: '#007AFF', borderColor: '#007AFF' },
  checkmark: { color: '#fff', fontWeight: 'bold' },
  body: { flex: 1, marginHorizontal: 12 },
  name: { color: '#e0e0e0', fontSize: 15 },
  input: { color: '#fff', fontSize: 15, padding: 4, backgroundColor: '#1f1f1f', borderRadius: 4 },
  detail: { color: '#999', fontSize: 12, marginTop: 2 },
  arrow: { paddingHorizontal: 10, paddingVertical: 8 },
  arrowText: { color: '#999', fontSize: 14 },
  footer: { flexDirection: 'row', gap: 8, padding: 12 },
  button: { flex: 1, padding: 14, borderRadius: 8, alignItems: 'center', backgroundColor: '#3a3a3a' },
  primary: { backgroundColor: '#007AFF' },
  disabled: { opacity: 0.5 },
  buttonText: { color: '#fff', fontWeight: '600' },
});

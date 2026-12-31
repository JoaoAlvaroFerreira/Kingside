/** What an import is about to save, with the chance to correct it first. */
import React, { useState } from 'react';
import { FlatList, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { RepertoireColor } from '@types';
import { normalizeFen } from '@/types/repertoire.types';
import type { ChapterSource } from '@services/pgn/buildChapters';
import { DraftChapter, mergeSelected, moveChapter } from '@services/pgn/importDraft';
import { START_FEN } from '@services/pgn/startFen';
import { Icon } from '@components/Icon';
import { createStyles, useColors } from '@/theme';

export interface DraftRepertoire {
  color: RepertoireColor;
  chapters: DraftChapter[];
  /** How many games of the file it was built from, and what decided the chapters. */
  games: number;
  source: ChapterSource;
}

/** Labels of the games an import could not take in whole. */
export interface UnreadableGames {
  skipped: string[];
  cut: string[];
}

interface Props {
  drafts: DraftRepertoire[];
  unreadable: UnreadableGames;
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
  | { kind: 'heading'; key: string; draft: DraftRepertoire }
  | { kind: 'chapter'; key: string; draft: number; chapter: DraftChapter };

const count = (n: number, noun: string) => `${n.toLocaleString()} ${noun}${n === 1 ? '' : 's'}`;
const title = (color: RepertoireColor) => (color === 'white' ? 'White' : 'Black');

const SOURCE_NOTE: Record<ChapterSource, string> = {
  header: 'Games are grouped by the chapter names in the file.',
  'each-game': 'Each game in the file is a chapter.',
  openings: 'The file names no chapters, so games are grouped by opening.',
};

/** How the file's games became these chapters, and what the unusual ones are. */
function DraftSummary({ draft }: { draft: DraftRepertoire }) {
  const styles = useStyles();
  const { chapters, games, source } = draft;
  const lines = chapters.reduce((sum, chapter) => sum + chapter.lines.length, 0);
  const reading = chapters.filter(chapter => chapter.lines.length === 0).length;
  const elsewhere = chapters.filter(c => normalizeFen(c.moveTree.startFen) !== START_FEN).length;
  return (
    <View style={styles.summary}>
      <Text style={styles.heading}>
        {title(draft.color)}: {count(games, 'game')} → {count(chapters.length, 'chapter')}
      </Text>
      <Text style={styles.note}>
        {SOURCE_NOTE[source]} {count(lines, 'line')} to drill.
      </Text>
      {reading > 0 && (
        <Text style={styles.note}>
          {reading} reading only: text and model games, never drilled.
        </Text>
      )}
      {elsewhere > 0 && (
        <Text style={styles.note}>
          {elsewhere} from a set-up position: their games don’t start at move one, and nothing else in the
          file leads there. A chapter with several such positions is split into numbered parts.
        </Text>
      )}
    </View>
  );
}

/** What was left out, by name, so it can be looked up in the file. */
function UnreadableNotice({ skipped, cut }: UnreadableGames) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  if (skipped.length + cut.length === 0) return null;
  return (
    <TouchableOpacity style={[styles.colorBar, styles.warning]} onPress={() => setOpen(!open)}>
      {skipped.length > 0 && (
        <Text style={styles.colorText}>{count(skipped.length, 'game')} could not be read and will be missing.</Text>
      )}
      {open && skipped.map(label => <Text key={label} style={styles.unreadable}>{label}</Text>)}
      {cut.length > 0 && (
        <Text style={styles.colorText}>{count(cut.length, 'game')} cut short at a move that cannot be played.</Text>
      )}
      {open && cut.map(label => <Text key={label} style={styles.unreadable}>{label}</Text>)}
      <Text style={styles.unreadable}>{open ? 'Tap to hide' : 'Tap to see which'}</Text>
    </TouchableOpacity>
  );
}

export function ImportPreview(props: Props) {
  const styles = useStyles();
  const colors = useColors();
  const { drafts, onChange, suggested } = props;
  const [selected, setSelected] = useState(new Set<string>());
  const [renaming, setRenaming] = useState<string | null>(null);

  const rows: Row[] = drafts.flatMap((draft, index) => [
    {
      kind: 'heading' as const,
      key: `heading-${draft.color}`,
      draft,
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
    if (item.kind === 'heading') return <DraftSummary draft={item.draft} />;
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
          {isSelected && <Icon name="check" color={colors.onAccent} size={14} strokeWidth={3} />}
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
        ListHeaderComponent={<UnreadableNotice {...props.unreadable} />}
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
          <Text style={[styles.buttonText, styles.primaryText]}>{props.isSaving ? `Saving… ${Math.round(props.savedFraction * 100)}%` : 'Save'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const useStyles = createStyles(colors => ({
  container: { flex: 1, backgroundColor: colors.surface },
  hint: { color: colors.textSecondary, fontSize: 13, padding: 12 },
  colorBar: { marginHorizontal: 12, marginBottom: 8, padding: 12, borderRadius: 12, backgroundColor: colors.surfaceRaised },
  warning: { backgroundColor: colors.accentTint },
  colorText: { color: colors.text },
  summary: { padding: 12, gap: 4 },
  heading: { color: colors.text, fontSize: 16, fontWeight: '600' },
  note: { color: colors.textSecondary, fontSize: 13 },
  unreadable: { color: colors.warningText, fontSize: 12, marginTop: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  body: { flex: 1, marginHorizontal: 12 },
  name: { color: colors.text, fontSize: 15 },
  input: { color: colors.text, fontSize: 15, padding: 4, backgroundColor: colors.surface, borderRadius: 8 },
  detail: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  arrow: { paddingHorizontal: 10, paddingVertical: 8 },
  arrowText: { color: colors.textSecondary, fontSize: 14 },
  footer: { flexDirection: 'row', gap: 8, padding: 12 },
  button: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center', backgroundColor: colors.surfaceRaised },
  primary: { backgroundColor: colors.accent },
  primaryText: { color: colors.onAccent },
  disabled: { opacity: 0.5 },
  buttonText: { color: colors.text, fontWeight: '600' },
}));

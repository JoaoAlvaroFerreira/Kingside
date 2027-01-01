/**
 * BuildBookScreen - build an opening book from an online account, on the device.
 *
 * Replaces the desktop step: enter a username and filters, and the book is fetched,
 * replayed and aggregated here. Long builds are resumable at month granularity, so an
 * interrupted one offers to continue rather than start over.
 */

import React, { useLayoutEffect, useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  Alert, ActivityIndicator, AppState, Switch,
} from 'react-native';
import { FetchSpec, FetchAccount, GameSourceId, Speed, SPEEDS, FetchError, FetchCancelled } from '@types';
import { BookBuilder, BuildProgress, BuildResult } from '@services/books/BookBuilder';
import { getBookJob, pauseBookJob, runBookJob, useBookJob } from '@services/books/bookJob';
import { bookErrorText } from '@services/books/bookErrors';
import { BookService, PendingBuild } from '@services/books/BookService';
import { BookKind, BookRecord } from '@types';
import { whenVisible } from '@services/background/backgroundWork';
import { useKeepAwakeWhile } from '@hooks/useKeepAwakeWhile';
import { createStyles, useColors } from '@/theme';

const SOURCE_LABEL: Record<GameSourceId, string> = {
  chesscom: 'Chess.com',
  lichess: 'Lichess',
};

/** Speeds worth offering; ultrabullet and correspondence are rarely wanted for a book. */
const SPEED_LABEL: Record<Speed, string> = {
  ultrabullet: 'Ultra',
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rapid',
  classical: 'Classical',
  correspondence: 'Daily',
};

/** Android takes the network from a hidden app whose background service it has ended. */
const lostWhileHidden = (error: unknown) =>
  AppState.currentState === 'background' && error instanceof FetchError && error.reason === 'network';

interface Props {
  navigation: any;
  route?: { params?: { refreshBookId?: string; kind?: 'master' | 'opponent'; resume?: boolean } };
}

export default function BuildBookScreen({ navigation, route }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const refreshBookId = route?.params?.refreshBookId;
  const kind = route?.params?.kind ?? 'master';
  const preparing = kind === 'opponent';
  const [source, setSource] = useState<GameSourceId>('chesscom');
  const [username, setUsername] = useState('');
  /** Accounts already added. One player is often several handles across both sites. */
  const [accounts, setAccounts] = useState<FetchAccount[]>([]);
  const [speeds, setSpeeds] = useState<Speed[]>(['bullet', 'blitz', 'rapid', 'classical']);
  const [ratedOnly, setRatedOnly] = useState(false);
  const [standardOnly, setStandardOnly] = useState(true);
  const [color, setColor] = useState<'white' | 'black' | undefined>(undefined);
  const [sinceYear, setSinceYear] = useState('');

  const progress = useBookJob()?.progress;
  const building = progress !== undefined;
  useKeepAwakeWhile(building);
  const [pending, setPending] = useState<PendingBuild | null>(null);
  const shouldResume = useRef(route?.params?.resume ?? false);

  useEffect(() => {
    if (building) return;
    BookService.getPendingBuild().then(found => {
      setPending(found);
      if (found && shouldResume.current) resume(found);
      shouldResume.current = false;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [building]);

  // The work outlives the screen, which may be gone by the time it ends
  const leave = () => {
    if (navigation.isFocused()) navigation.goBack();
  };

  // Arriving with a book id means "top this one up", not "build a new one".
  useEffect(() => {
    if (!refreshBookId || getBookJob()) return;
    let cancelled = false;
    BookService.listBooks().then(books => {
      const book = books.find(b => b.id === refreshBookId);
      if (book && !cancelled) runRefresh(book);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshBookId]);

  const runRefresh = async (book: BookRecord) => {
    try {
      const result = await runBookJob(
        book.kind === 'opponent' ? 'Downloading games' : 'Refreshing opening book', { kind: book.kind, bookId: book.id },
        (onProgress, signal) => BookBuilder.refresh(book, onProgress, signal)
      );
      Alert.alert(
        result.upToDate ? 'Already Up To Date' : book.kind === 'opponent' ? 'Opponent Updated' : 'Book Refreshed',
        result.upToDate
          ? `${book.name} already covers every month available.`
          : [
              book.name,
              '',
              `${result.months} month${result.months === 1 ? '' : 's'} added`,
              `${result.newGames.toLocaleString()} games added`,
              `${result.newPositions.toLocaleString()} new positions`,
              `${Math.round(result.seconds)}s`,
              ...(result.remaining > 0
                ? ['', `${result.remaining} months still missing — Refresh again to continue.`]
                : []),
            ].join('\n'),
        [{ text: 'OK', onPress: leave }]
      );
    } catch (error: any) {
      if (error instanceof FetchCancelled) {
        // Finished months were marked as they completed, so the next refresh resumes here.
        Alert.alert('Refresh Paused', 'The months already fetched are kept.');
        leave();
        return;
      }
      if (lostWhileHidden(error)) return whenVisible(() => runRefresh(book));
      Alert.alert(
        'Refresh Failed',
        bookErrorText(error, book.kind)
      );
      leave();
    }
  };

  const toggleSpeed = (speed: Speed) => {
    setSpeeds(current =>
      current.includes(speed) ? current.filter(s => s !== speed) : [...current, speed]
    );
  };

  const addAccount = () => {
    const name = username.trim();
    if (!name) return;
    const exists = accounts.some(
      a => a.source === source && a.username.toLowerCase() === name.toLowerCase()
    );
    if (!exists) setAccounts([...accounts, { source, username: name }]);
    setUsername('');
  };

  const removeAccount = (index: number) => {
    setAccounts(accounts.filter((_, i) => i !== index));
  };

  const buildSpec = (): FetchSpec | null => {
    // The typed-but-not-yet-added name counts: forgetting to press Add is not a reason to
    // refuse to build.
    const pending = username.trim();
    const all = pending && !accounts.some(
      a => a.source === source && a.username.toLowerCase() === pending.toLowerCase()
    ) ? [...accounts, { source, username: pending }] : accounts;

    if (all.length === 0) {
      Alert.alert('Account Required', `Enter the ${SOURCE_LABEL[source]} account to build from.`);
      return null;
    }
    if (speeds.length === 0) {
      Alert.alert('No Speeds Selected', 'Pick at least one time control.');
      return null;
    }
    const year = parseInt(sinceYear, 10);
    if (sinceYear.trim() && (isNaN(year) || year < 2000 || year > new Date().getFullYear())) {
      Alert.alert('Invalid Year', 'Enter a four-digit year, or leave it blank for everything.');
      return null;
    }
    return {
      accounts: all,
      speeds,
      ratedOnly,
      standardOnly,
      color,
      since: sinceYear.trim() ? new Date(Date.UTC(year, 0, 1)) : undefined,
    };
  };

  const run = async (
    bookKind: BookKind,
    build: (onProgress: (p: BuildProgress) => void, signal: AbortSignal) => Promise<BuildResult>
  ) => {
    const isOpponent = bookKind === 'opponent';
    try {
      const result = await runBookJob(isOpponent ? 'Downloading games' : 'Building opening book', { kind: bookKind }, build);
      Alert.alert(
        (isOpponent ? 'Opponent Added' : 'Book Built') + (result.remaining > 0 ? ' (recent months)' : ''),
        [
          result.record.name,
          '',
          `${result.games.toLocaleString()} games`,
          `${result.positions.toLocaleString()} positions indexed`,
          `${(result.record.sizeBytes / 1048576).toFixed(0)} MB`,
          `${Math.round(result.seconds)}s`,
          ...(result.remaining > 0
            ? ['', `${result.remaining} older months not fetched yet. Use Refresh in ${isOpponent ? 'Prepare Against' : 'Settings'} to continue.`]
            : []),
        ].join('\n'),
        [{ text: 'OK', onPress: leave }]
      );
    } catch (error: any) {
      if (error instanceof FetchCancelled) {
        // The file and its finished months survive, so this is a pause, not a loss.
        Alert.alert(isOpponent ? 'Download Paused' : 'Build Paused', 'The months already finished are kept — you can resume.');
        return;
      }
      const message = bookErrorText(error, bookKind);
      const work = isOpponent ? 'Download' : 'Build';
      const interrupted = lostWhileHidden(error);
      const kept = await BookService.getPendingBuild();
      if (kept && interrupted) return whenVisible(() => resume(kept));
      if (kept) {
        Alert.alert(`${work} Interrupted`, `${message}\n\nThe months already finished are kept — you can resume.`);
      } else {
        Alert.alert(`${work} Failed`, message);
      }
    }
  };

  const handleBuild = () => {
    const spec = buildSpec();
    if (!spec) return;
    const displayName = spec.accounts.map(a => a.username).join(', ');
    run(kind, (onProgress, signal) =>
      BookBuilder.build(spec, displayName, onProgress, signal, undefined, kind));
  };

  useLayoutEffect(() => {
    if (preparing) navigation.setOptions({ title: 'Add Opponent' });
  }, [navigation, preparing]);

  const resume = (build: PendingBuild) =>
    run(build.kind ?? 'master', (onProgress, signal) => BookBuilder.resume(build, onProgress, signal));

  const handleDiscard = () => {
    Alert.alert(pending?.kind === 'opponent' ? 'Discard Download?' : 'Discard Build?', 'The months already downloaded are deleted.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: async () => {
          await BookService.discardPendingBuild();
          setPending(null);
        },
      },
    ]);
  };

  if (building) {
    const pct = progress && progress.periodsTotal
      ? Math.round((progress.periodsDone / progress.periodsTotal) * 100)
      : 0;
    return (
      <View style={styles.progressContainer}>
        <ActivityIndicator size="large" color={colors.accentText} />
        <Text style={styles.progressPhase}>{progress?.phase ?? 'Working…'}</Text>
        {!!progress?.periodsTotal && (
          <Text style={styles.progressMeta}>
            {progress.periodsDone} / {progress.periodsTotal} months ({pct}%)
          </Text>
        )}
        <Text style={styles.progressMeta}>
          {(progress?.games ?? 0).toLocaleString()} games · {(progress?.plies ?? 0).toLocaleString()} moves read
        </Text>
        <TouchableOpacity
          style={styles.cancelButton}
          onPress={pauseBookJob}
        >
          <Text style={styles.buttonText}>Pause</Text>
        </TouchableOpacity>
        <Text style={styles.hint}>
          Finished months are saved as they complete, so pausing loses nothing.
        </Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {!!pending && (
        <View style={styles.resumeCard}>
          <Text style={styles.resumeTitle}>{pending.kind === 'opponent' ? 'Unfinished download' : 'Unfinished build'}</Text>
          <Text style={styles.resumeMeta}>
            {pending.displayName} — the months already done are kept.
          </Text>
          <View style={styles.row}>
            <TouchableOpacity style={styles.resumeButton} onPress={() => resume(pending)}>
              <Text style={[styles.buttonText, styles.resumeText]}>Resume</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.discardButton} onPress={handleDiscard}>
              <Text style={styles.buttonText}>Discard</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <Text style={styles.label}>Source</Text>
      <View style={styles.row}>
        {(Object.keys(SOURCE_LABEL) as GameSourceId[]).map(id => (
          <TouchableOpacity
            key={id}
            style={[styles.chip, source === id && styles.chipActive]}
            onPress={() => setSource(id)}
          >
            <Text style={[styles.chipText, source === id && styles.chipTextActive]}>
              {SOURCE_LABEL[id]}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.label}>Accounts</Text>
      {accounts.map((account, index) => (
        <View key={`${account.source}:${account.username}`} style={styles.accountRow}>
          <Text style={styles.accountText}>
            {SOURCE_LABEL[account.source]} · {account.username}
          </Text>
          <TouchableOpacity onPress={() => removeAccount(index)}>
            <Text style={styles.accountRemove}>Remove</Text>
          </TouchableOpacity>
        </View>
      ))}
      <View style={styles.accountAddRow}>
        <TextInput
          style={[styles.input, styles.accountInput]}
          value={username}
          onChangeText={setUsername}
          placeholder={source === 'chesscom' ? 'chess.com username' : 'lichess username'}
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          onSubmitEditing={addAccount}
        />
        <TouchableOpacity style={styles.accountAdd} onPress={addAccount}>
          <Text style={styles.buttonText}>Add</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.label}>Time controls</Text>
      <View style={styles.wrapRow}>
        {SPEEDS.map(speed => (
          <TouchableOpacity
            key={speed}
            style={[styles.chip, speeds.includes(speed) && styles.chipActive]}
            onPress={() => toggleSpeed(speed)}
          >
            <Text style={[styles.chipText, speeds.includes(speed) && styles.chipTextActive]}>
              {SPEED_LABEL[speed]}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* An opponent's colour is picked when preparing, so their profile always has both */}
      {!preparing && (
        <>
          <Text style={styles.label}>Colour</Text>
          <View style={styles.row}>
            {([undefined, 'white', 'black'] as const).map(option => (
              <TouchableOpacity
                key={option ?? 'both'}
                style={[styles.chip, color === option && styles.chipActive]}
                onPress={() => setColor(option)}
              >
                <Text style={[styles.chipText, color === option && styles.chipTextActive]}>
                  {option ? option[0].toUpperCase() + option.slice(1) : 'Both'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      )}

      <View style={styles.switchRow}>
        <View style={styles.switchLabel}>
          <Text style={styles.label}>Rated only</Text>
        </View>
        <Switch value={ratedOnly} onValueChange={setRatedOnly}
          trackColor={{ false: colors.control, true: colors.accent }} thumbColor={colors.onFill} />
      </View>

      <View style={styles.switchRow}>
        <View style={styles.switchLabel}>
          <Text style={styles.label}>Standard chess only</Text>
        </View>
        <Switch value={standardOnly} onValueChange={setStandardOnly}
          trackColor={{ false: colors.control, true: colors.accent }} thumbColor={colors.onFill} />
      </View>

      <Text style={styles.label}>From year (blank = everything)</Text>
      <TextInput
        style={styles.input}
        value={sinceYear}
        onChangeText={setSinceYear}
        placeholder="2023"
        placeholderTextColor={colors.textMuted}
        keyboardType="numeric"
      />

      <TouchableOpacity style={styles.buildButton} onPress={handleBuild}>
        <Text style={[styles.buttonText, styles.primaryText]}>{preparing ? 'Add Opponent' : 'Build Book'}</Text>
      </TouchableOpacity>

      <Text style={styles.hint}>
        Newest games first, for about two minutes. Refresh adds older ones.
      </Text>
    </ScrollView>
  );
}

const useStyles = createStyles(colors => ({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 48 },
  label: { color: colors.text, fontSize: 15, fontWeight: '600', marginBottom: 8, marginTop: 12 },
  hint: { color: colors.textMuted, fontSize: 12, lineHeight: 17, marginTop: 8 },
  input: {
    backgroundColor: colors.surface, color: colors.text, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 15,
  },
  row: { flexDirection: 'row', gap: 8 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  accountRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: colors.surface, borderRadius: 12, paddingHorizontal: 14,
    paddingVertical: 12, marginBottom: 8,
  },
  accountText: { color: colors.text, fontSize: 14, flex: 1 },
  accountRemove: { color: colors.dangerText, fontSize: 13, fontWeight: '600' },
  accountAddRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  accountInput: { flex: 1 },
  accountAdd: {
    backgroundColor: colors.accentMuted, borderRadius: 12,
    paddingHorizontal: 20, paddingVertical: 13,
  },
  chip: {
    paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.accentTint, borderColor: colors.accent },
  chipText: { color: colors.textMuted, fontSize: 14, fontWeight: '600' },
  chipTextActive: { color: colors.text },
  switchRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginTop: 12,
  },
  switchLabel: { flex: 1, paddingRight: 12 },
  buildButton: {
    backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 16,
    alignItems: 'center', marginTop: 28,
  },
  cancelButton: {
    backgroundColor: colors.control, borderRadius: 12, paddingVertical: 14,
    paddingHorizontal: 40, marginTop: 28,
  },
  buttonText: { color: colors.text, fontSize: 16, fontWeight: '600' },
  primaryText: { color: colors.onAccent },
  progressContainer: {
    flex: 1, backgroundColor: colors.background, alignItems: 'center',
    justifyContent: 'center', padding: 32,
  },
  progressPhase: { color: colors.text, fontSize: 17, fontWeight: '600', marginTop: 20, textAlign: 'center' },
  progressMeta: { color: colors.textMuted, fontSize: 14, marginTop: 8, textAlign: 'center' },
  resumeCard: {
    backgroundColor: colors.surface, borderRadius: 12, padding: 16,
    borderLeftWidth: 3, borderLeftColor: colors.warningText, marginBottom: 12,
  },
  resumeTitle: { color: colors.warningText, fontSize: 15, fontWeight: '700', marginBottom: 4 },
  resumeMeta: { color: colors.textSecondary, fontSize: 13, marginBottom: 12 },
  resumeText: { color: colors.onAccent },
  resumeButton: {
    backgroundColor: colors.accent, borderRadius: 10, paddingVertical: 10,
    paddingHorizontal: 24,
  },
  discardButton: {
    backgroundColor: colors.dangerTint, borderRadius: 10, paddingVertical: 10,
    paddingHorizontal: 24,
  },
}));

import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, Alert, Platform, ActivityIndicator } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { nameImported } from '@services/games/myGame';
import { PGNService } from '@services/pgn/PGNService';
import { decodeCp1252, isMisdecoded } from '@services/pgn/decodePgn';
import { buildChapters } from '@services/pgn/buildChapters';
import { addChapters, matchingChapter, suggestColor } from '@services/pgn/importDraft';
import { ImportPreview, DraftRepertoire, UnreadableGames } from '@components/ImportPreview';
import { ImportDestination } from '@components/repertoire/ImportDestination';
import { OpeningClassifier } from '@services/openings/OpeningClassifier';
import { LichessService } from '@services/lichess/LichessService';
import { useStore } from '@store';
import { RepertoireColor, BookImportError } from '@types';
import { splitByOrientation } from '@services/pgn/splitByOrientation';
import { BookService } from '@services/books/BookService';
import { useKeepAwakeWhile } from '@hooks/useKeepAwakeWhile';
import { useEntitlement } from '@hooks/useEntitlement';
import { ProLabel, ProTouchable } from '@components/tiers/ProLock';
import { canAddRepertoires } from '@services/tiers/tiers';
import { reportBackgroundProgress, runInBackground } from '@services/background/backgroundWork';
import { Icon } from '@components/Icon';
import { createStyles, useColors } from '@/theme';

// Three import types: repertoire, user games, master games
type ImportType = 'repertoire' | 'my-games' | 'master-games';

interface ImportPGNScreenProps {
  route: {
    params: {
      target: ImportType;
    };
  };
  navigation: any;
}

/** Each rejection reason gets the action that actually fixes it. */
function bookErrorMessage(error: BookImportError): string {
  switch (error.reason) {
    case 'not-a-database':
      return 'That file is not a SQLite database. Pick the .kbook file produced by the book generator.';
    case 'not-a-book':
      return 'That database is not an opening book - it has no book tables. Pick a .kbook file.';
    case 'unsupported-version':
      return error.message;
    case 'copy-failed':
      return `The file could not be copied into the app: ${error.message}`;
    case 'already-installed':
      return error.message;
  }
}

function generateId(): string {
  return Math.random().toString(36).substr(2, 9);
}

const IMPORT_TIMEOUT_MS = 600000; // 10 minutes for the whole import

/**
 * Thrown to unwind an import that the user cancelled or that outran its
 * deadline. Both cases must leave the database untouched, so this is raised
 * before any write and never treated as a parse failure.
 */
class ImportAbortedError extends Error {
  constructor(public reason: 'cancelled' | 'timeout') {
    super(reason === 'cancelled' ? 'Import cancelled' : 'Import timed out');
  }
}

type ParsedGames = ReturnType<typeof PGNService.parseMultipleGames>;
type ColorGroup = { color: RepertoireColor; games: ParsedGames };

type Preview = { groups: ColorGroup[]; drafts: DraftRepertoire[]; unreadable: UnreadableGames };

const MAX_NAMED = 8;

function reportUnreadable({ skipped, cut }: UnreadableGames): void {
  const named = (labels: string[]) => [
    ...labels.slice(0, MAX_NAMED),
    ...(labels.length > MAX_NAMED ? [`and ${labels.length - MAX_NAMED} more`] : []),
  ].join('\n');
  const parts = [
    skipped.length > 0 && `${skipped.length} game(s) could not be read and were skipped:\n${named(skipped)}`,
    cut.length > 0 && `${cut.length} game(s) contain a move that cannot be played; the main line stops there:\n${named(cut)}`,
  ].filter(Boolean);
  if (parts.length > 0) Alert.alert('Some content could not be read', parts.join('\n\n'));
}

export default function ImportPGNScreen({ route, navigation }: ImportPGNScreenProps) {
  const styles = useStyles();
  const colors = useColors();
  const { target } = route.params;
  const [pgnText, setPgnText] = useState('');
  const [name, setName] = useState('');
  const [color, setColor] = useState<RepertoireColor>('white');
  const [isImporting, setIsImporting] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0, phase: '' });
  const [fileSelected, setFileSelected] = useState(false);
  const [lichessUsername, setLichessUsername] = useState('');
  const [masterGameCount, setMasterGameCount] = useState('50');
  const [masterDaysBack, setMasterDaysBack] = useState('0');
  const [isImportingLichess, setIsImportingLichess] = useState(false);
  const [lichessStudyUrl, setLichessStudyUrl] = useState('');
  const [bothColors, setBothColors] = useState(false);
  const [isImportingBook, setIsImportingBook] = useState(false);
  // .kbook is a private format with no public generator, so its button is not advertised
  const [showBookFile, setShowBookFile] = useState(false);
  const [addToExisting, setAddToExisting] = useState(false);
  const [addToId, setAddToId] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [savedFraction, setSavedFraction] = useState(0);
  const savedRef = useRef(false);
  const repertoires = useStore(s => s.repertoires);
  const addRepertoire = useStore(s => s.addRepertoire);
  const { tier, showPaywall } = useEntitlement();
  const updateRepertoire = useStore(s => s.updateRepertoire);
  const addTo = addToExisting ? repertoires.find(r => r.id === addToId) : undefined;
  const addUserGames = useStore(s => s.addUserGames);
  const userName = useStore(s => s.userName);
  const addMasterGames = useStore(s => s.addMasterGames);
  const cancelRequestedRef = useRef(false);
  const deadlineRef = useRef(0);
  useKeepAwakeWhile(isImporting || isImportingLichess || isImportingBook || isSaving);

  useEffect(() => {
    if (isSaving) reportBackgroundProgress('Saving...', savedFraction, 1);
    else reportBackgroundProgress(progress.phase, progress.current, progress.total);
  }, [isSaving, savedFraction, progress]);

  // Import work is synchronous between batch yields, so an abort can only be
  // observed at a yield point. Every loop that yields calls this first.
  const throwIfAborted = () => {
    if (cancelRequestedRef.current) throw new ImportAbortedError('cancelled');
    if (deadlineRef.current && Date.now() > deadlineRef.current) {
      throw new ImportAbortedError('timeout');
    }
  };

  const readFileWithTimeout = async (uri: string, timeoutMs: number = 15000): Promise<string> => {
    const readNative = async () => {
      const text = await FileSystem.readAsStringAsync(uri);
      if (!isMisdecoded(text)) return text;
      return decodeCp1252(await FileSystem.readAsStringAsync(uri, { encoding: 'base64' }));
    };
    const fileReadPromise = Platform.OS === 'web' ? fetch(uri).then(r => r.text()) : readNative();

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('File read timeout after 15 seconds')), timeoutMs)
    );

    return Promise.race([fileReadPromise, timeoutPromise]);
  };

  const handleFilePick = async () => {
    try {
      // Accept .pgn, .txt, and other text files
      // Using '*/*' to work around web file picker limitations
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });
      console.log('File picker result:', result);

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const file = result.assets[0];
        console.log('Reading file:', file.uri);

        cancelRequestedRef.current = false;
        setFileSelected(true);
        setProgress({ current: 0, total: 0, phase: 'Reading file...' });

        let content: string;

        try {
          content = await readFileWithTimeout(file.uri, 15000);
        } catch (timeoutError) {
          setFileSelected(false);
          Alert.alert(
            'File Read Timed Out',
            'The file could not be read within 15 seconds. It may be too large or corrupted. Nothing was saved.'
          );
          return;
        }

        // The read itself can't be interrupted, so a cancel pressed during it
        // is honoured here - before any parsing or writing begins.
        if (cancelRequestedRef.current) {
          cancelRequestedRef.current = false;
          setFileSelected(false);
          Alert.alert('Import Cancelled', 'The import was cancelled. Nothing was saved.');
          return;
        }

        console.log('File content length:', content.length);

        // Don't set pgnText for large files (would freeze UI)
        // Only show in text area if < 100KB
        if (content.length < 100000) {
          setPgnText(content);
        }

        // Auto-submit for game imports, but not for repertoire (needs name)
        if (target === 'my-games' || target === 'master-games') {
          // Import immediately
          await handleImport(content);
        } else if (target === 'repertoire') {
          if (addTo || (!addToExisting && name.trim())) {
            await handleImport(content);
          } else {
            // No destination yet: show the text (if small enough) and wait
            setFileSelected(false);
            Alert.alert('Info', addToExisting
              ? 'Please choose a repertoire and click Import'
              : 'Please enter a repertoire name and click Import');
          }
        }
      }
    } catch (error) {
      console.error('File pick error:', error);
      setFileSelected(false);
      Alert.alert('Error', 'Failed to read file: ' + error);
    }
  };

  const processBatch = async <T,>(
    items: T[],
    batchSize: number,
    processor: (item: T, index: number) => any,
    phase: string
  ): Promise<any[]> => {
    const results: any[] = [];
    const _totalBatches = Math.ceil(items.length / batchSize);

    for (let i = 0; i < items.length; i += batchSize) {
      throwIfAborted();
      const batch = items.slice(i, i + batchSize);
      const batchResults = batch.map((item, localIndex) => processor(item, i + localIndex));
      results.push(...batchResults);

      setProgress({
        current: Math.min(i + batchSize, items.length),
        total: items.length,
        phase
      });

      // Yield to UI between batches
      await new Promise(resolve => requestAnimationFrame(resolve));
    }

    return results;
  };

  const handleLichessImport = async (mode: 'master' | 'user') => {
    const username = lichessUsername.trim();

    if (!username) {
      const msg = 'Please enter a Lichess username';
      Alert.alert('Error', msg);
      return;
    }

    setIsImportingLichess(true);
    setProgress({ current: 0, total: 0, phase: 'Fetching games from Lichess...' });

    try {
      await runInBackground('Importing from Lichess', () => fetchAndImportGames(username, mode));
    } catch (error: any) {
      console.error('[ImportPGN] Lichess import error:', error);
      Alert.alert('Import Error', error?.message || String(error));
    } finally {
      setIsImportingLichess(false);
      setIsImporting(false);
    }
  };

  const fetchAndImportGames = async (username: string, mode: 'master' | 'user') => {
    console.log('[ImportPGN] Fetching games for username:', username);

    // Both targets take the same controls now: the username is entered here rather than
    // read from a global setting, so one account is not silently assumed to be yours.
    const max = parseInt(masterGameCount, 10) || 50;
    const daysBack = parseInt(masterDaysBack, 10) || 0;
    const pgns = mode === 'master'
      ? await LichessService.fetchMasterGames(username, max, daysBack || undefined)
      : await LichessService.fetchUserGames(username, max, daysBack || undefined);

    if (pgns.length === 0) {
      Alert.alert('No Games', `No games found for user "${username}"`);
      return;
    }

    console.log('[ImportPGN] Fetched', pgns.length, 'PGNs from Lichess');

    const combinedPgn = pgns.join('\n\n');

    setIsImporting(true);
    const imported = await handleImport(combinedPgn);
    if (!imported) return;

    Alert.alert('Success', `Imported ${pgns.length} games from ${username}`);
    if (mode === 'master') setLichessUsername('');
  };

  const handleLichessStudyImport = async () => {
    const studyId = LichessService.parseStudyId(lichessStudyUrl);
    if (!studyId) {
      Alert.alert('Invalid Study', 'Please enter a valid Lichess study URL or ID.');
      return;
    }

    setIsImportingLichess(true);
    setProgress({ current: 0, total: 0, phase: 'Fetching study from Lichess...' });

    try {
      await runInBackground('Importing Lichess study', async () => {
        const pgn = await LichessService.fetchStudyPGN(studyId);

        setIsImporting(true);
        if (await handleImport(pgn)) setLichessStudyUrl('');
      });
    } catch (error: any) {
      console.error('[ImportPGN] Lichess study import error:', error);
      Alert.alert('Import Error', error?.message || String(error));
    } finally {
      setIsImportingLichess(false);
      setIsImporting(false);
    }
  };

  const handleCancelImport = () => {
    cancelRequestedRef.current = true;
    setProgress(p => ({ ...p, phase: 'Cancelling...' }));
  };

  const buildDrafts = async (groups: ColorGroup[]): Promise<DraftRepertoire[]> => {
    const drafts: DraftRepertoire[] = [];
    for (const group of groups) {
      setProgress({ current: 0, total: 0, phase: 'Grouping chapters...' });
      await new Promise(resolve => requestAnimationFrame(resolve));

      const { chapters, source } = await buildChapters(group.games, group.color, async (current, total, phase) => {
        setProgress({ current, total, phase: `${phase}...` });
        await new Promise(resolve => requestAnimationFrame(resolve));
        throwIfAborted();
      });
      if (chapters.length === 0) continue;
      drafts.push({
        color: group.color,
        games: group.games.length,
        source,
        chapters: chapters.map(chapter => ({ ...chapter, key: generateId() })),
      });
    }
    if (drafts.length === 0) throw new Error('No moves found to build a repertoire from');
    throwIfAborted();
    return drafts;
  };

  // Leaving with a built import would throw away minutes of work on a stray Back
  useEffect(() => {
    if (!preview) return;
    return navigation.addListener('beforeRemove', (event: any) => {
      if (savedRef.current) return;
      event.preventDefault();
      Alert.alert('Discard this import?', 'Nothing has been saved yet.', [
        { text: 'Keep', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: () => setPreview(null) },
      ]);
    });
  }, [navigation, preview]);

  const switchColor = async () => {
    if (!preview) return;
    const [group] = preview.groups;
    const groups: ColorGroup[] = [{ ...group, color: group.color === 'white' ? 'black' : 'white' }];

    setIsImporting(true);
    cancelRequestedRef.current = false;
    deadlineRef.current = Date.now() + IMPORT_TIMEOUT_MS;
    try {
      const drafts = await buildDrafts(groups);
      setColor(groups[0].color);
      setPreview({ ...preview, groups, drafts });
    } catch (error: any) {
      if (!(error instanceof ImportAbortedError)) Alert.alert('Rebuild Failed', error?.message || String(error));
    } finally {
      setIsImporting(false);
      cancelRequestedRef.current = false;
      deadlineRef.current = 0;
    }
  };

  const isFull = (colors: RepertoireColor[]) => !canAddRepertoires(tier, repertoires, colors);

  /** False, with the paywall shown, when these would go past the Free repertoire limit. */
  const roomFor = (colors: RepertoireColor[]) => {
    if (!isFull(colors)) return true;
    showPaywall('repertoires');
    return false;
  };

  const savePreview = async () => {
    if (!preview) return;
    // Checked here too: Switch Color can move an import to the side that is full.
    if (!addTo && !roomFor(preview.drafts.map(draft => draft.color))) return;
    setIsSaving(true);
    setSavedFraction(0);
    try {
      await runInBackground('Saving repertoire', () => writePreview(preview));
      savedRef.current = true;
      navigation.goBack();
    } catch (error: any) {
      Alert.alert('Save Failed', error?.message || String(error));
      setIsSaving(false);
    }
  };

  const writePreview = async (preview: Preview) => {
    if (addTo) {
      await updateRepertoire({
        ...addTo,
        chapters: addChapters(addTo.chapters, preview.drafts[0].chapters, generateId),
        updatedAt: new Date(),
      }, (done, total) => setSavedFraction(done / total));
    } else {
      for (const [index, { color: side, chapters }] of preview.drafts.entries()) {
        const classification = OpeningClassifier.classifyRepertoire(
          preview.groups.find(group => group.color === side)!.games,
          g => PGNService.toUserGame(g).moves,
          g => PGNService.getECO(g),
        );
        await addRepertoire({
          id: generateId(),
          name,
          color: side,
          openingType: classification.openingType,
          eco: classification.eco,
          chapters: chapters.map(({ key: _key, ...chapter }, order) => ({
            ...chapter,
            id: generateId(),
            pgn: '',
            order,
            createdAt: new Date(),
            updatedAt: new Date(),
          })),
          createdAt: new Date(),
          updatedAt: new Date(),
        }, (done, total) => setSavedFraction((index + done / total) / preview.drafts.length));
      }
    }
  };

  const handleImport = (textOverride?: string): Promise<boolean> =>
    runInBackground('Importing PGN', () => importText(textOverride));

  const importText = async (textOverride?: string): Promise<boolean> => {
    // Ensure textOverride is a string (not an event object from button press)
    const text = (typeof textOverride === 'string' ? textOverride : pgnText);
    if (!text || !text.trim()) {
      Alert.alert('Error', 'Please enter or select a PGN');
      return false;
    }

    setIsImporting(true);
    setProgress({ current: 0, total: 0, phase: 'Parsing PGN...' });

    cancelRequestedRef.current = false;
    deadlineRef.current = Date.now() + IMPORT_TIMEOUT_MS;

    let games: ReturnType<typeof PGNService.parseMultipleGames> = [];
    let skipped: string[] = [];
    const unreadable = (): UnreadableGames => ({
      skipped,
      cut: games.filter(game => game.truncated).map(game => game.label ?? ''),
    });

    try {
      console.log('Starting PGN import, target:', target);
      console.log('PGN text length:', text.length);

      ({ games, skipped } = PGNService.parsePgn(text));
      console.log('Parsed games:', games.length);

      setProgress({ current: 0, total: games.length, phase: `Processing ${games.length} games...` });

      if (games.length === 0) {
        Alert.alert('Error', 'No valid games found in PGN');
        setIsImporting(false);
        return false;
      }

      if (target === 'repertoire') {
        if (!addTo && (addToExisting || !name.trim())) {
          Alert.alert('Error', addToExisting ? 'Please choose a repertoire' : 'Please enter a repertoire name');
          setIsImporting(false);
          setFileSelected(false);
          return false;
        }

        // With "both colors" the games are split by orientation first and each side becomes
        // its own repertoire, so every colour-based feature (tabs, training, review) keeps
        // seeing a repertoire with one colour.
        let groups: ColorGroup[];
        if (addTo) {
          groups = [{ color: addTo.color, games }];
        } else if (bothColors) {
          const split = splitByOrientation(games, color);
          groups = (['white', 'black'] as const)
            .map(side => ({ color: side, games: split[side] }))
            .filter(group => group.games.length > 0);
        } else {
          groups = [{ color, games }];
        }

        // Before the slow part, not after it.
        if (!addTo && !roomFor(groups.map(group => group.color))) {
          setIsImporting(false);
          setFileSelected(false);
          return false;
        }

        const drafts = await buildDrafts(groups);
        setPreview({ groups, drafts, unreadable: unreadable() });
        setIsImporting(false);
        setFileSelected(false);

      } else if (target === 'my-games') {
        // Process user games in batches
        const userGames = await processBatch(games, 50, (g) => ({
          id: generateId(),
          ...nameImported(PGNService.toUserGame(g), userName),
          pgn: PGNService.toPGNString(g),
          importedAt: new Date(),
        }), 'Processing user games');

        throwIfAborted();
        setProgress({ current: userGames.length, total: userGames.length, phase: 'Saving games...' });
        await addUserGames(userGames);

        setIsImporting(false);
        setFileSelected(false);

        // Auto-navigate back
        navigation.goBack();

      } else if (target === 'master-games') {
        // Process master games in batches
        const masterGames = await processBatch(games, 50, (g) => ({
          id: generateId(),
          ...PGNService.toUserGame(g),
          pgn: PGNService.toPGNString(g),
          importedAt: new Date(),
        }), 'Processing master games');

        throwIfAborted();
        setProgress({ current: masterGames.length, total: masterGames.length, phase: 'Saving games...' });
        await addMasterGames(masterGames);

        setIsImporting(false);
        setFileSelected(false);

        // Auto-navigate back
        navigation.goBack();
      }
    } catch (error: any) {
      setIsImporting(false);
      setFileSelected(false);

      if (error instanceof ImportAbortedError) {
        console.log('[ImportPGN] Import aborted:', error.reason);
        Alert.alert(
          error.reason === 'cancelled' ? 'Import Cancelled' : 'Import Timed Out',
          error.reason === 'cancelled'
            ? 'The import was cancelled. Nothing was saved.'
            : `The import ran longer than ${IMPORT_TIMEOUT_MS / 60000} minutes and was stopped. Nothing was saved - try importing a smaller file.`
        );
        return false;
      }

      console.error('Import error:', error);
      const errorMessage = error?.message || String(error);
      Alert.alert(
        'Import Failed',
        `Failed to parse PGN. Please ensure the file contains valid chess notation. Nothing was saved.\n\nError: ${errorMessage}`
      );
      return false;
    } finally {
      cancelRequestedRef.current = false;
      deadlineRef.current = 0;
    }
    // A repertoire's preview says this itself
    if (target !== 'repertoire') reportUnreadable(unreadable());
    return true;
  };

  const getTitle = () => {
    switch (target) {
      case 'repertoire': return 'Import Repertoire';
      case 'my-games': return 'Import My Games';
      case 'master-games': return 'Import Master Games';
    }
  };

  /**
   * Import a prebuilt opening book (.kbook).
   *
   * Deliberately does NOT go through readFileWithTimeout: a book is a 100MB+ SQLite file
   * and reading one into a JS string is the exact failure this format exists to avoid.
   * The file is copied and opened, never parsed.
   */
  const handleBookImport = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) return;

      const file = result.assets[0];
      setIsImportingBook(true);
      const suggested = (file.name || '').replace(/\.kbook$/i, '');
      const record = await BookService.importBook(file.uri, suggested);
      setIsImportingBook(false);

      const summary = [
        record.name,
        '',
        `${record.gameCount.toLocaleString()} games`,
        `${record.positionCount.toLocaleString()} positions indexed`,
        `${(record.sizeBytes / 1048576).toFixed(0)} MB`,
        ...(record.hasGames ? [] : ['', 'Counts only - individual games are not included.']),
      ].join('\n');

      Alert.alert('Book Imported', summary, [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
    } catch (error: any) {
      setIsImportingBook(false);
      const message = error instanceof BookImportError
        ? bookErrorMessage(error)
        : `The book could not be imported: ${error?.message ?? error}`;
      Alert.alert('Import Failed', message);
    }
  };

  if (preview && !isImporting) {
    const canSwitch = !addTo && preview.drafts.length === 1 && !bothColors;
    const suggestion = canSwitch ? suggestColor(preview.drafts[0].chapters) : undefined;
    return (
      <ImportPreview
        drafts={preview.drafts}
        unreadable={preview.unreadable}
        onChange={(index, chapters) => setPreview(current => current && {
          ...current,
          drafts: current.drafts.map((draft, i) => (i === index ? { ...draft, chapters } : draft)),
        })}
        joinsExisting={chapter => !!addTo && !!matchingChapter(addTo.chapters, chapter)}
        onSwitchColor={canSwitch ? switchColor : undefined}
        suggested={suggestion === preview.drafts[0].color ? undefined : suggestion}
        isSaving={isSaving}
        savedFraction={savedFraction}
        onSave={savePreview}
        onDiscard={() => setPreview(null)}
      />
    );
  }

  return (
    <ScrollView style={styles.container}>
      <Text style={styles.title}>{getTitle()}</Text>

      {(isImporting || fileSelected) && (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.accentText} />
          {progress.phase && (
            <Text style={styles.loadingPhase}>
              {progress.phase}
            </Text>
          )}
          {progress.total > 0 && (
            <>
              <Text style={styles.loadingText}>
                {progress.current} / {progress.total}
              </Text>
              <Text style={styles.loadingSubtext}>
                {Math.round((progress.current / progress.total) * 100)}%
              </Text>
            </>
          )}
          <TouchableOpacity
            style={styles.cancelImportButton}
            onPress={handleCancelImport}
            activeOpacity={0.7}
          >
            <Text style={styles.cancelImportText}>Cancel Import</Text>
          </TouchableOpacity>
          <Text style={styles.cancelImportHint}>Cancelling discards the import - nothing is saved.</Text>
        </View>
      )}

      {!isImporting && !fileSelected && !isImportingLichess && (
        <>
          {/* Lichess import (Master Games) */}
          {target === 'master-games' && (
            <View style={styles.lichessSection}>
              <Text style={styles.sectionTitle}>Import from Lichess</Text>
              <TextInput
                style={styles.input}
                value={lichessUsername}
                onChangeText={setLichessUsername}
                placeholder="Enter Lichess username"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <View style={styles.inlineRow}>
                <View style={styles.inlineField}>
                  <Text style={styles.label}>Game count</Text>
                  <TextInput
                    style={styles.input}
                    value={masterGameCount}
                    onChangeText={setMasterGameCount}
                    placeholder="50"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="numeric"
                  />
                </View>
                <View style={styles.inlineField}>
                  <Text style={styles.label}>Days back (0 = all time)</Text>
                  <TextInput
                    style={styles.input}
                    value={masterDaysBack}
                    onChangeText={setMasterDaysBack}
                    placeholder="0"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="numeric"
                  />
                </View>
              </View>
              <TouchableOpacity
                style={[styles.lichessButton, (!lichessUsername.trim() || isImportingLichess) && styles.buttonDisabled]}
                onPress={() => handleLichessImport('master')}
                disabled={!lichessUsername.trim() || isImportingLichess}
              >
                <Text style={styles.buttonText}>
                  {isImportingLichess ? 'Importing from Lichess...' : 'Import from Lichess'}
                </Text>
              </TouchableOpacity>
              <View style={styles.divider}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>OR</Text>
                <View style={styles.dividerLine} />
              </View>

              {/* A book is a prebuilt frequency index, not games to parse — a corpus far
                  too large to import as PGN arrives this way instead. */}
              <Text style={styles.sectionTitle} onLongPress={() => setShowBookFile(true)}>Opening Book</Text>
              <Text style={styles.bookHint}>
                A book is a move-frequency index over a whole account — far more games than
                can be imported one by one. Its moves join the Master arrows on the board.
              </Text>
              <ProTouchable
                feature="openingBooks"
                style={styles.lichessButton}
                onPress={() => navigation.navigate('BuildBook')}
              >
                <ProLabel feature="openingBooks" style={styles.buttonText}>Build From Account…</ProLabel>
              </ProTouchable>
              {showBookFile && (
                <ProTouchable
                  feature="openingBooks"
                  style={[styles.secondaryButton, isImportingBook && styles.buttonDisabled]}
                  onPress={handleBookImport}
                  disabled={isImportingBook}
                >
                  <ProLabel feature="openingBooks" style={styles.buttonText}>
                    {isImportingBook ? 'Importing book…' : 'Import .kbook File'}
                  </ProLabel>
                </ProTouchable>
              )}

              <View style={styles.divider}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>OR</Text>
                <View style={styles.dividerLine} />
              </View>
            </View>
          )}

          {/* Lichess import (My Games) */}
          {target === 'my-games' && (
            <View style={styles.lichessSection}>
              <Text style={styles.sectionTitle}>Import from Lichess</Text>
              <TextInput
                style={styles.input}
                value={lichessUsername}
                onChangeText={setLichessUsername}
                placeholder="Enter Lichess username"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <View style={styles.inlineRow}>
                <View style={styles.inlineField}>
                  <Text style={styles.label}>Game count</Text>
                  <TextInput
                    style={styles.input}
                    value={masterGameCount}
                    onChangeText={setMasterGameCount}
                    placeholder="50"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="numeric"
                  />
                </View>
                <View style={styles.inlineField}>
                  <Text style={styles.label}>Days back (0 = all time)</Text>
                  <TextInput
                    style={styles.input}
                    value={masterDaysBack}
                    onChangeText={setMasterDaysBack}
                    placeholder="0"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="numeric"
                  />
                </View>
              </View>
              <TouchableOpacity
                style={[styles.lichessButton, (!lichessUsername.trim() || isImportingLichess) && styles.buttonDisabled]}
                onPress={() => handleLichessImport('user')}
                disabled={!lichessUsername.trim() || isImportingLichess}
              >
                <Text style={styles.buttonText}>
                  {isImportingLichess ? 'Importing from Lichess...' : 'Import from Lichess'}
                </Text>
              </TouchableOpacity>
              <View style={styles.divider}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>OR</Text>
                <View style={styles.dividerLine} />
              </View>
            </View>
          )}

          {/* Repertoire-specific fields */}
          {target === 'repertoire' && (
            <>
              {repertoires.length > 0 && (
                <ImportDestination
                  repertoires={repertoires}
                  addToExisting={addToExisting}
                  selectedId={addToId}
                  onModeChange={setAddToExisting}
                  onSelect={setAddToId}
                  disabled={isImporting || fileSelected}
                />
              )}

              {!addToExisting && (
                <>
                  <TextInput
                    style={styles.input}
                    placeholder="Repertoire name"
                    placeholderTextColor={colors.textMuted}
                    value={name}
                    onChangeText={setName}
                    editable={!isImporting && !fileSelected}
                  />

                  {/* Color toggle */}
                  <View style={styles.colorToggle}>
                    <Text style={styles.label}>Playing as:</Text>
                    <View style={styles.colorButtons}>
                      <ProTouchable
                        feature="repertoires"
                        locked={isFull(['white'])}
                        style={[styles.colorBtn, color === 'white' && styles.colorBtnActive]}
                        onPress={() => setColor('white')}
                      >
                        <ProLabel
                          feature="repertoires"
                          locked={isFull(['white'])}
                          style={[styles.colorBtnText, color === 'white' && styles.colorBtnTextActive]}
                        >
                          White
                        </ProLabel>
                      </ProTouchable>
                      <ProTouchable
                        feature="repertoires"
                        locked={isFull(['black'])}
                        style={[styles.colorBtn, color === 'black' && styles.colorBtnActive]}
                        onPress={() => setColor('black')}
                      >
                        <ProLabel
                          feature="repertoires"
                          locked={isFull(['black'])}
                          style={[styles.colorBtnText, color === 'black' && styles.colorBtnTextActive]}
                        >
                          Black
                        </ProLabel>
                      </ProTouchable>
                    </View>
                  </View>

                  {/* Both colors: split a Lichess study by its chapter orientation */}
                  <TouchableOpacity
                    style={styles.optionToggle}
                    onPress={() => setBothColors(!bothColors)}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.checkbox, bothColors && styles.checkboxActive]}>
                      {bothColors && <Icon name="check" color={colors.onAccent} size={14} strokeWidth={3} />}
                    </View>
                    <Text style={styles.optionLabel}>
                      Both colors (split by chapter orientation; untagged chapters use &quot;Playing as&quot;)
                    </Text>
                  </TouchableOpacity>
                </>
              )}
            </>
          )}

          {/* Lichess Study Import */}
          <View style={styles.lichessSection}>
            <Text style={styles.sectionTitle}>Import from Lichess Study</Text>
            <TextInput
              style={styles.input}
              value={lichessStudyUrl}
              onChangeText={setLichessStudyUrl}
              placeholder="Lichess study URL or ID"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TouchableOpacity
              style={[styles.lichessButton, (!lichessStudyUrl.trim() || isImportingLichess) && styles.buttonDisabled]}
              onPress={handleLichessStudyImport}
              disabled={!lichessStudyUrl.trim() || isImportingLichess}
            >
              <Text style={styles.buttonText}>
                {isImportingLichess ? 'Importing Study...' : 'Import Study'}
              </Text>
            </TouchableOpacity>
            <View style={styles.divider}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>OR</Text>
              <View style={styles.dividerLine} />
            </View>
          </View>

          <TouchableOpacity
            style={[styles.button, (isImporting || fileSelected) && styles.buttonDisabled]}
            onPress={handleFilePick}
            disabled={isImporting || fileSelected}
          >
            <Text style={styles.buttonText}>Select PGN File</Text>
          </TouchableOpacity>

          {/* Paste a PGN directly — a game copied out of a chat or a site is not a file. */}
          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>OR</Text>
            <View style={styles.dividerLine} />
          </View>

          <Text style={styles.sectionTitle}>Paste PGN</Text>
          <TextInput
            style={[styles.input, styles.pgnInput]}
            value={pgnText}
            onChangeText={setPgnText}
            placeholder={'1. e4 e5 2. Nf3 ...'}
            placeholderTextColor={colors.textMuted}
            multiline
            textAlignVertical="top"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!isImporting && !fileSelected}
          />
          <TouchableOpacity
            style={[styles.button, !pgnText.trim() && styles.buttonDisabled]}
            onPress={() => handleImport(pgnText)}
            disabled={!pgnText.trim() || isImporting || fileSelected}
          >
            <Text style={styles.buttonText}>Import Pasted PGN</Text>
          </TouchableOpacity>
        </>
      )}
    </ScrollView>
  );
}

const useStyles = createStyles(colors => ({
  cancelImportButton: {
    marginTop: 18,
    paddingVertical: 10,
    paddingHorizontal: 24,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.dangerText,
  },
  cancelImportText: {
    color: colors.dangerText,
    fontSize: 15,
    fontWeight: '600',
  },
  cancelImportHint: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 8,
    textAlign: 'center',
  },
  container: {
    flex: 1,
    padding: 10,
    backgroundColor: colors.surface,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 12,
  },
  input: {
    backgroundColor: colors.surfaceRaised,
    borderRadius: 12,
    padding: 12,
    color: colors.text,
    marginBottom: 10,
    fontSize: 16,
  },
  pgnInput: {
    minHeight: 120,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 13,
  },
  label: {
    color: colors.text,
    fontSize: 14,
    marginBottom: 8,
  },
  colorToggle: {
    marginBottom: 10,
  },
  colorButtons: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  colorBtn: {
    flex: 1,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
  },
  colorBtnActive: {
    backgroundColor: colors.accent,
  },
  colorBtnText: {
    color: colors.textMuted,
    fontSize: 16,
    fontWeight: '600',
  },
  colorBtnTextActive: {
    color: colors.onAccent,
  },
  button: {
    backgroundColor: colors.accent,
    padding: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 10,
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  buttonText: {
    color: colors.onAccent,
    fontSize: 16,
    fontWeight: '600',
  },
  textArea: {
    backgroundColor: colors.surfaceRaised,
    borderRadius: 12,
    padding: 12,
    color: colors.text,
    fontSize: 14,
    fontFamily: 'monospace',
    minHeight: 200,
    textAlignVertical: 'top',
    marginBottom: 10,
  },
  importButton: {
    backgroundColor: colors.accent,
    padding: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 24,
  },
  loadingContainer: {
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 200,
  },
  loadingPhase: {
    color: colors.accentText,
    fontSize: 16,
    fontWeight: '600',
    marginTop: 10,
  },
  loadingText: {
    color: colors.text,
    fontSize: 16,
    marginTop: 8,
  },
  loadingSubtext: {
    color: colors.textMuted,
    fontSize: 14,
    marginTop: 8,
  },
  lichessSection: {
    marginBottom: 16,
    padding: 10,
    backgroundColor: colors.surfaceRaised,
    borderRadius: 12,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
  },
  lichessButton: {
    backgroundColor: colors.accent,
    padding: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 8,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.control,
  },
  dividerText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
    marginHorizontal: 12,
  },
  secondaryButton: {
    backgroundColor: colors.surfaceRaised,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  bookHint: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 10,
  },
  inlineRow: {
    flexDirection: 'row',
    gap: 12,
  },
  inlineField: {
    flex: 1,
  },
  optionToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    paddingVertical: 8,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  checkboxActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  optionLabel: {
    flexShrink: 1,
    color: colors.text,
    fontSize: 14,
  },
}));

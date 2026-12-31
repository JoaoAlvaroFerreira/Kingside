/**
 * SettingsScreen - Global settings for game review
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Switch,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import { useStore } from '@store';
import { BackupService } from '@services/backup/BackupService';
import { BookService } from '@services/books/BookService';
import { AboutSection } from '@components/settings/AboutSection';
import { BoardAppearanceSection } from '@components/settings/BoardAppearanceSection';
import { ComputerOpponentSection } from '@components/settings/ComputerOpponentSection';
import { ThemeSection } from '@components/settings/ThemeSection';
import { TrainingReminderSection } from '@components/settings/TrainingReminderSection';
import { UserNameSection } from '@components/settings/UserNameSection';
import { VoiceSection } from '@components/settings/VoiceSection';
import { voiceAvailable } from '@services/speech/voice';
import { useEntitlement } from '@hooks/useEntitlement';
import { ProLabel, ProTouchable } from '@components/tiers/ProLock';
import { BookBuilder } from '@services/books/BookBuilder';
import { BookRecord } from '@types';
import { useKeepAwakeWhile } from '@hooks/useKeepAwakeWhile';
import { reportBackgroundProgress, runInBackground } from '@services/background/backgroundWork';
import { createStyles, useColors } from '@/theme';

type SettingsTab = 'board' | 'engine' | 'training' | 'voice' | 'data' | 'about';

/** `saves` marks the tabs holding settings that wait for the Save button. */
const TABS: { key: SettingsTab; label: string; saves?: boolean }[] = [
  { key: 'board', label: 'Board' },
  { key: 'engine', label: 'Engine', saves: true },
  { key: 'training', label: 'Training', saves: true },
  ...(voiceAvailable ? [{ key: 'voice' as const, label: 'Voice' }] : []),
  { key: 'data', label: 'Data', saves: true },
  { key: 'about', label: 'About' },
];

interface SettingsScreenProps {
  navigation: any;
}

export default function SettingsScreen({ navigation }: SettingsScreenProps) {
  const styles = useStyles();
  const colors = useColors();
  const reviewSettings = useStore(s => s.reviewSettings);
  const saveReviewSettings = useStore(s => s.saveReviewSettings);
  const resetIntros = useStore(s => s.resetIntros);
  const setDevTier = useStore(s => s.setDevTier);
  const { tier } = useEntitlement();
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<SettingsTab>('board');
  const reloadDatabase = useStore(s => s.reloadDatabase);
  const [backupBusy, setBackupBusy] = useState(false);
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [bookBusy, setBookBusy] = useState(false);
  useKeepAwakeWhile(bookBusy);

  // Engine settings
  const [moveTime, setMoveTime] = useState(reviewSettings.engine.moveTime.toString());
  const [depth, setDepth] = useState(reviewSettings.engine.depth.toString());
  const [threads, setThreads] = useState(reviewSettings.engine.threads.toString());
  const [multiPV, setMultiPV] = useState(reviewSettings.engine.multiPV.toString());

  // Display options
  const [showEvalBar, setShowEvalBar] = useState(reviewSettings.showEvalBar);
  const [showBestMove, setShowBestMove] = useState(reviewSettings.showBestMove);
  const [autoAdvanceDelay, setAutoAdvanceDelay] = useState(reviewSettings.autoAdvanceDelay.toString());

  // Training timing settings
  const [correctDelay, setCorrectDelay] = useState(reviewSettings.training.correctDelayMs.toString());
  const [incorrectDelay, setIncorrectDelay] = useState(reviewSettings.training.incorrectDelayMs.toString());
  const [lineCompleteDelay, setLineCompleteDelay] = useState(reviewSettings.training.lineCompleteDelayMs.toString());
  const [opponentAnimation, setOpponentAnimation] = useState(reviewSettings.training.opponentAnimation);

  // Opening books
  const [playerMovesOnly, setPlayerMovesOnly] = useState(reviewSettings.books.playerMovesOnly);

  // Update local state when store changes
  useEffect(() => {
    setMoveTime(reviewSettings.engine.moveTime.toString());
    setDepth(reviewSettings.engine.depth.toString());
    setThreads(reviewSettings.engine.threads.toString());
    setMultiPV(reviewSettings.engine.multiPV.toString());
    setShowEvalBar(reviewSettings.showEvalBar);
    setShowBestMove(reviewSettings.showBestMove);
    setAutoAdvanceDelay(reviewSettings.autoAdvanceDelay.toString());
    setCorrectDelay(reviewSettings.training.correctDelayMs.toString());
    setIncorrectDelay(reviewSettings.training.incorrectDelayMs.toString());
    setLineCompleteDelay(reviewSettings.training.lineCompleteDelayMs.toString());
    setOpponentAnimation(reviewSettings.training.opponentAnimation);
    setPlayerMovesOnly(reviewSettings.books.playerMovesOnly);
  }, [reviewSettings]);

  const validateSettings = (): string | null => {
    const moveTimeNum = parseInt(moveTime, 10);
    if (isNaN(moveTimeNum) || moveTimeNum < 100 || moveTimeNum > 10000) {
      return 'Analysis time must be between 100ms and 10000ms';
    }

    const depthNum = parseInt(depth, 10);
    if (isNaN(depthNum) || depthNum < 1 || depthNum > 30) {
      return 'Depth must be between 1 and 30';
    }

    const threadsNum = parseInt(threads, 10);
    if (isNaN(threadsNum) || threadsNum < 1 || threadsNum > 4) {
      return 'Threads must be between 1 and 4';
    }

    const multiPVNum = parseInt(multiPV, 10);
    if (isNaN(multiPVNum) || multiPVNum < 1 || multiPVNum > 5) {
      return 'MultiPV must be between 1 and 5';
    }

    const delayNum = parseInt(autoAdvanceDelay, 10);
    if (isNaN(delayNum) || delayNum < 0 || delayNum > 10000) {
      return 'Auto-advance delay must be between 0ms and 10000ms';
    }

    for (const [val, label] of [
      [correctDelay, 'Correct delay'],
      [incorrectDelay, 'Incorrect delay'],
      [lineCompleteDelay, 'Line complete delay'],
    ] as const) {
      const num = parseInt(val, 10);
      if (isNaN(num) || num < 0 || num > 5000) {
        return `${label} must be between 0ms and 5000ms`;
      }
    }

    return null;
  };

  const notify = (title: string, message: string) => {
    if (Platform.OS === 'web') {
      window.alert(`${title}

${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const refreshBooks = async () => {
    setBooks(await BookService.listBooks());
  };

  useEffect(() => { refreshBooks(); }, []);

  /** Re-index a book from the games it already stores; nothing is downloaded. */
  const handleRebuild = (book: BookRecord) => {
    Alert.alert(
      'Rebuild Index?',
      `Re-reads the ${book.gameCount.toLocaleString()} games already stored in "${book.name}". ` +
      'Nothing is downloaded. Large books take several minutes.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Rebuild',
          onPress: async () => {
            setBookBusy(true);
            try {
              const controller = new AbortController();
              const result = await runInBackground('Rebuilding index', () => BookBuilder.rebuildIndex(
                book, p => reportBackgroundProgress(p.phase, p.periodsDone, p.periodsTotal), controller.signal
              ));
              await refreshBooks();
              Alert.alert(
                'Index Rebuilt',
                `${result.newPositions.toLocaleString()} positions · ${Math.round(result.seconds)}s`
              );
            } catch (e: any) {
              Alert.alert('Rebuild Failed', `${e?.message ?? e}`);
            } finally {
              setBookBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleDeleteBook = (id: string, name: string) => {
    Alert.alert(
      'Delete Book',
      `Delete "${name}"? Its file is removed from the device. Repertoires and games are untouched.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setBookBusy(true);
            try {
              await BookService.deleteBook(id);
              await refreshBooks();
            } catch (e: any) {
              Alert.alert('Delete Failed', `${e?.message ?? e}`);
            } finally {
              setBookBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleExport = async () => {
    setBackupBusy(true);
    try {
      const result = await BackupService.exportDatabase();
      if (result.status !== 'cancelled') {
        notify(result.status === 'ok' ? 'Backup Saved' : 'Export Failed', result.message);
      }
    } finally {
      setBackupBusy(false);
    }
  };

  const runRestore = async () => {
    setBackupBusy(true);
    try {
      const result = await BackupService.importDatabase();
      if (result.status === 'ok') {
        // The file on disk changed underneath the store, so re-read all of it.
        await reloadDatabase();
        // The restored kingside.db carries its own book registry, which may not match the
        // book files actually on disk. Reconcile both directions before showing the list.
        await BookService.closeAll();
        await BookService.pruneOrphanFiles();
        await refreshBooks();
        notify('Backup Restored', result.message);
      } else if (result.status === 'error') {
        notify('Restore Failed', result.message);
      }
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestore = () => {
    const msg = 'This replaces every repertoire, game and setting currently in the app. Export a backup first if you want to keep them.';
    if (Platform.OS === 'web') {
      if (window.confirm(`Restore from backup?

${msg}`)) void runRestore();
    } else {
      Alert.alert('Restore From Backup?', msg, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Restore', style: 'destructive', onPress: () => void runRestore() },
      ]);
    }
  };

  const handleSave = async () => {
    const error = validateSettings();
    if (error) {
      const msg = error;
      if (Platform.OS === 'web') {
        window.alert(msg);
      } else {
        Alert.alert('Validation Error', msg);
      }
      return;
    }

    setSaving(true);
    try {
      await saveReviewSettings({
        engine: {
          moveTime: parseInt(moveTime, 10),
          depth: parseInt(depth, 10),
          threads: parseInt(threads, 10),
          multiPV: parseInt(multiPV, 10),
        },
        showEvalBar,
        showBestMove,
        autoAdvanceDelay: parseInt(autoAdvanceDelay, 10),
        training: {
          correctDelayMs: parseInt(correctDelay, 10),
          incorrectDelayMs: parseInt(incorrectDelay, 10),
          lineCompleteDelayMs: parseInt(lineCompleteDelay, 10),
          opponentAnimation,
        },
        books: {
          playerMovesOnly,
        },
      });

      const msg = 'Settings saved successfully!';
      if (Platform.OS === 'web') {
        window.alert(msg);
      } else {
        Alert.alert('Success', msg);
      }
    } catch (error) {
      const msg = `Failed to save settings: ${error}`;
      if (Platform.OS === 'web') {
        window.alert(msg);
      } else {
        Alert.alert('Error', msg);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    const confirmReset = async () => {
      const defaults = {
        moveTime: '1000',
        depth: '12',
        threads: '1',
        multiPV: '3',
        showEvalBar: true,
        showBestMove: false,
        autoAdvanceDelay: '0',
        correctDelay: '150',
        incorrectDelay: '500',
        lineCompleteDelay: '150',
        opponentAnimation: false,
      };

      setMoveTime(defaults.moveTime);
      setDepth(defaults.depth);
      setThreads(defaults.threads);
      setMultiPV(defaults.multiPV);
      setShowEvalBar(defaults.showEvalBar);
      setShowBestMove(defaults.showBestMove);
      setAutoAdvanceDelay(defaults.autoAdvanceDelay);
      setCorrectDelay(defaults.correctDelay);
      setIncorrectDelay(defaults.incorrectDelay);
      setLineCompleteDelay(defaults.lineCompleteDelay);
      setOpponentAnimation(defaults.opponentAnimation);

      await saveReviewSettings({
        engine: {
          moveTime: 1000,
          depth: 12,
          threads: 1,
          multiPV: 3,
        },
        showEvalBar: true,
        showBestMove: false,
        autoAdvanceDelay: 0,
        training: {
          correctDelayMs: 150,
          incorrectDelayMs: 500,
          lineCompleteDelayMs: 150,
          opponentAnimation: false,
        },
      });
    };

    if (Platform.OS === 'web') {
      if (window.confirm('Reset all settings to defaults?')) {
        confirmReset();
      }
    } else {
      Alert.alert('Reset Settings', 'Reset all settings to defaults?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Reset', style: 'destructive', onPress: confirmReset },
      ]);
    }
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Text style={styles.backButtonText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Settings</Text>
        <TouchableOpacity onPress={handleReset} style={styles.resetButton}>
          <Text style={styles.resetButtonText}>Reset</Text>
        </TouchableOpacity>
      </View>

      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {TABS.map(({ key, label }) => (
            <TouchableOpacity
              key={key}
              style={[styles.tab, tab === key && styles.tabActive]}
              onPress={() => setTab(key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === key }}
            >
              <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <ScrollView key={tab} style={styles.scrollView} contentContainerStyle={styles.content}>
        {tab === 'board' && <>
          <ThemeSection />
          <BoardAppearanceSection />
        </>}

        {tab === 'engine' && <>
          {/* Engine Settings */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Engine Configuration</Text>
            <Text style={styles.sectionDescription}>
              Local Stockfish engine for position analysis and move classification
            </Text>

            <View style={styles.row}>
              <View style={[styles.field, styles.fieldHalf]}>
                <Text style={styles.label}>Analysis Time (ms)</Text>
                <TextInput
                  style={styles.input}
                  value={moveTime}
                  onChangeText={setMoveTime}
                  placeholder="1000"
                  keyboardType="numeric"
                  placeholderTextColor={colors.textMuted}
                />
                <Text style={styles.hint}>How long the engine thinks about each position. 100-10000 (default: 1000)</Text>
              </View>

              <View style={[styles.field, styles.fieldHalf]}>
                <Text style={styles.label}>Depth</Text>
                <TextInput
                  style={styles.input}
                  value={depth}
                  onChangeText={setDepth}
                  placeholder="12"
                  keyboardType="numeric"
                  placeholderTextColor={colors.textMuted}
                />
                <Text style={styles.hint}>How deep Game Review searches each position, unless the time runs out first. Lower is faster. The board always uses the full time. 1-30 (default: 12)</Text>
              </View>
            </View>

            <View style={styles.row}>
              <View style={[styles.field, styles.fieldHalf]}>
                <Text style={styles.label}>Threads</Text>
                <TextInput
                  style={styles.input}
                  value={threads}
                  onChangeText={setThreads}
                  placeholder="1"
                  keyboardType="numeric"
                  placeholderTextColor={colors.textMuted}
                />
                <Text style={styles.hint}>CPU cores Stockfish may use. Higher is stronger but drains battery. 1-4 (default: 1)</Text>
              </View>

              <View style={[styles.field, styles.fieldHalf]}>
                <Text style={styles.label}>MultiPV</Text>
                <TextInput
                  style={styles.input}
                  value={multiPV}
                  onChangeText={setMultiPV}
                  placeholder="3"
                  keyboardType="numeric"
                  placeholderTextColor={colors.textMuted}
                />
                <Text style={styles.hint}>How many candidate lines the engine reports at once. 1-5 lines (default: 3)</Text>
              </View>
            </View>

            <View style={styles.infoNote}>
              <Text style={styles.noteText}>
                Move classification uses Lichess-style win probability analysis. Blunders, mistakes, and inaccuracies are detected automatically based on win% changes.
              </Text>
            </View>
          </View>

          {/* Game Review */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Game Review</Text>

            <View style={styles.switchRow}>
              <View style={styles.switchLabel}>
                <Text style={styles.label}>Show Evaluation Bar</Text>
                <Text style={styles.hint}>Display vertical eval bar during review</Text>
              </View>
              <Switch
                value={showEvalBar}
                onValueChange={setShowEvalBar}
                trackColor={{ false: colors.control, true: colors.accent }}
                thumbColor={colors.onFill}
              />
            </View>

            <View style={styles.switchRow}>
              <View style={styles.switchLabel}>
                <Text style={styles.label}>Show Best Move</Text>
                <Text style={styles.hint}>{"Highlight engine's best move on board"}</Text>
              </View>
              <Switch
                value={showBestMove}
                onValueChange={setShowBestMove}
                trackColor={{ false: colors.control, true: colors.accent }}
                thumbColor={colors.onFill}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Auto-Advance Delay (ms)</Text>
              <TextInput
                style={styles.input}
                value={autoAdvanceDelay}
                onChangeText={setAutoAdvanceDelay}
                placeholder="0"
                keyboardType="numeric"
                placeholderTextColor={colors.textMuted}
              />
              <Text style={styles.hint}>Auto-step to the next move during review. 0 = manual navigation (default: 0)</Text>
            </View>
          </View>

          <ComputerOpponentSection />
        </>}

        {tab === 'training' && <>
          <TrainingReminderSection />

          {/* Training Timing */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Training Timing</Text>
            <Text style={styles.sectionDescription}>
              Control feedback delays during variation training
            </Text>

            <View style={styles.row}>
              <View style={[styles.field, styles.fieldHalf]}>
                <Text style={styles.label}>Correct Delay (ms)</Text>
                <TextInput
                  style={styles.input}
                  value={correctDelay}
                  onChangeText={setCorrectDelay}
                  placeholder="150"
                  keyboardType="numeric"
                  placeholderTextColor={colors.textMuted}
                />
                <Text style={styles.hint}>0-5000 (default: 150)</Text>
              </View>

              <View style={[styles.field, styles.fieldHalf]}>
                <Text style={styles.label}>Incorrect Delay (ms)</Text>
                <TextInput
                  style={styles.input}
                  value={incorrectDelay}
                  onChangeText={setIncorrectDelay}
                  placeholder="500"
                  keyboardType="numeric"
                  placeholderTextColor={colors.textMuted}
                />
                <Text style={styles.hint}>0-5000 (default: 500)</Text>
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Line Complete Delay (ms)</Text>
              <TextInput
                style={styles.input}
                value={lineCompleteDelay}
                onChangeText={setLineCompleteDelay}
                placeholder="150"
                keyboardType="numeric"
                placeholderTextColor={colors.textMuted}
              />
              <Text style={styles.hint}>Pause before advancing to next line in learn mode (default: 150)</Text>
            </View>

            <View style={styles.switchRow}>
              <View style={styles.switchLabel}>
                <Text style={styles.label}>Opponent Animation</Text>
                <Text style={styles.hint}>Brief pause to animate opponent moves (adds ~200ms)</Text>
              </View>
              <Switch
                value={opponentAnimation}
                onValueChange={setOpponentAnimation}
                trackColor={{ false: colors.control, true: colors.accent }}
                thumbColor={colors.onFill}
              />
            </View>
          </View>
        </>}

        {tab === 'voice' && <VoiceSection />}

        {tab === 'data' && <>
          {/* Backup & Restore */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Backup & Restore</Text>
            <Text style={styles.sectionDescription}>
              Save a copy of your repertoires, games and settings, or restore one.
            </Text>

            <TouchableOpacity
              style={[styles.backupButton, backupBusy && styles.saveButtonDisabled]}
              onPress={handleExport}
              disabled={backupBusy}
            >
              <Text style={styles.backupButtonText}>Export Backup</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.restoreButton, backupBusy && styles.saveButtonDisabled]}
              onPress={handleRestore}
              disabled={backupBusy}
            >
              <Text style={styles.backupButtonText}>Restore From Backup</Text>
            </TouchableOpacity>

            <Text style={styles.hint}>
              Restoring replaces everything currently in the app.
            </Text>
          </View>

          <UserNameSection />

          {/* Opening Books */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Opening Books</Text>
            <Text style={styles.sectionDescription}>
              Prebuilt move-frequency indexes. Their moves feed the Master arrows on the board.
            </Text>

            {books.length === 0 ? (
              <Text style={styles.hint}>
                No books installed. Import one from Import Master Games.
              </Text>
            ) : (
              books.map(book => (
                <View key={book.id} style={styles.bookRow}>
                  <View style={styles.bookInfo}>
                    <Text style={styles.bookName}>{book.name}</Text>
                    <Text style={styles.bookMeta}>
                      {book.gameCount.toLocaleString()} games ·{' '}
                      {book.positionCount.toLocaleString()} positions ·{' '}
                      {(book.sizeBytes / 1048576).toFixed(0)} MB
                    </Text>
                    {!!book.player && (
                      <Text style={styles.bookMeta}>Player: {book.player}</Text>
                    )}
                  </View>
                  <View style={styles.bookActions}>
                    <ProTouchable
                      feature="openingBooks"
                      style={styles.bookRefresh}
                      onPress={() => navigation.navigate('BuildBook', { refreshBookId: book.id })}
                      disabled={bookBusy}
                    >
                      <ProLabel feature="openingBooks" style={styles.bookRefreshText}>Refresh</ProLabel>
                    </ProTouchable>
                    <TouchableOpacity
                      style={styles.bookRefresh}
                      onPress={() => handleRebuild(book)}
                      disabled={bookBusy}
                    >
                      <Text style={styles.bookRefreshText}>Rebuild</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.bookDelete}
                      onPress={() => handleDeleteBook(book.id, book.name)}
                      disabled={bookBusy}
                    >
                      <Text style={styles.bookDeleteText}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}

            <View style={styles.switchRow}>
              <View style={styles.switchLabel}>
                <Text style={styles.label}>Player Moves Only</Text>
                <Text style={styles.hint}>
                  Show only the moves the book&apos;s own player chose, instead of every move
                  played from the position. Positions where the opponent is to move will show
                  nothing.
                </Text>
              </View>
              <Switch
                value={playerMovesOnly}
                onValueChange={setPlayerMovesOnly}
                trackColor={{ false: colors.control, true: colors.accent }}
                thumbColor={colors.onFill}
              />
            </View>

            <Text style={styles.hint}>
              Refresh fetches only the months a book does not have yet. Books are not
              included in backups — they are large and can be rebuilt from their source.
            </Text>
          </View>
        </>}

        {tab === 'about' && <>
          {/* Help */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Help</Text>
            <Text style={styles.sectionDescription}>
              Each feature screen explains itself the first time you open it.
            </Text>
            <TouchableOpacity
              style={styles.backupButton}
              onPress={async () => {
                await resetIntros();
                Alert.alert('Introductions Reset', 'They will appear again as you open each screen.');
              }}
            >
              <Text style={styles.backupButtonText}>Show Introductions Again</Text>
            </TouchableOpacity>
          </View>

          {__DEV__ && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Developer</Text>
              <View style={styles.devRow}>
                <Text style={styles.devLabel}>Pro tier (debug builds only)</Text>
                <Switch value={tier === 'pro'} onValueChange={on => setDevTier(on ? 'pro' : 'free')} />
              </View>
            </View>
          )}

          <AboutSection />
        </>}

        {/* The sections in their own files save each change at once */}
        {TABS.find(t => t.key === tab)?.saves && (
          <TouchableOpacity
            style={[styles.saveButton, saving && styles.saveButtonDisabled]}
            onPress={handleSave}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator size="small" color={colors.onAccent} />
            ) : (
              <Text style={styles.saveButtonText}>Save Settings</Text>
            )}
          </TouchableOpacity>
        )}
      </ScrollView>
    </View>
  );
}

const useStyles = createStyles(colors => ({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    minWidth: 60,
  },
  backButtonText: {
    color: colors.accentText,
    fontSize: 14,
    fontWeight: '600',
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
    flex: 1,
    textAlign: 'center',
  },
  resetButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    minWidth: 60,
    alignItems: 'flex-end',
  },
  resetButtonText: {
    color: colors.warningText,
    fontSize: 14,
    fontWeight: '600',
  },
  tabs: { flexGrow: 1, backgroundColor: colors.surface },
  tab: {
    flexGrow: 1, alignItems: 'center', paddingVertical: 12, paddingHorizontal: 12,
    borderBottomWidth: 2, borderBottomColor: 'transparent',
  },
  tabActive: { borderBottomColor: colors.accent },
  tabText: { color: colors.textSecondary, fontSize: 14, fontWeight: '600' },
  tabTextActive: { color: colors.text },
  scrollView: {
    flex: 1,
  },
  content: {
    padding: 10,
  },
  devRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  devLabel: { color: colors.text, fontSize: 14 },
  section: {
    marginBottom: 16,
  },
  bookRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  bookInfo: {
    flex: 1,
    paddingRight: 12,
  },
  bookName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 2,
  },
  bookMeta: {
    color: colors.textMuted,
    fontSize: 12,
  },
  bookActions: {
    alignItems: 'flex-end',
    gap: 6,
  },
  bookRefresh: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.accentTint,
  },
  bookRefreshText: {
    color: colors.accentText,
    fontSize: 13,
    fontWeight: '600',
  },
  bookDelete: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.dangerTint,
  },
  bookDeleteText: {
    color: colors.dangerText,
    fontSize: 13,
    fontWeight: '600',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 6,
  },
  sectionDescription: {
    fontSize: 13,
    color: colors.textSecondary,
    marginBottom: 10,
  },
  field: {
    marginBottom: 10,
  },
  fieldHalf: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 6,
  },
  input: {
    backgroundColor: colors.surface,
    color: colors.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 14,
  },
  hint: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 4,
  },
  infoNote: {
    backgroundColor: colors.surface,
    padding: 12,
    borderRadius: 10,
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
  },
  noteText: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    marginBottom: 8,
  },
  switchLabel: {
    flex: 1,
    marginRight: 10,
  },
  backupButton: {
    backgroundColor: colors.accentMuted,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 8,
  },
  restoreButton: {
    backgroundColor: colors.danger,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 8,
  },
  backupButtonText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  saveButton: {
    backgroundColor: colors.accent,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  saveButtonDisabled: {
    backgroundColor: colors.control,
  },
  saveButtonText: {
    color: colors.onAccent,
    fontSize: 16,
    fontWeight: '600',
  },
}));

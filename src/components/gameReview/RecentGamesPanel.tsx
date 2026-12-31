import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, ScrollView, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { useStore } from '@store';
import { DatabaseService } from '@services/database/DatabaseService';
import { RepertoireColor, UserGame } from '@types';
import {
  ACCOUNTS_SETTING, RECENT_GAME_COUNT, RECENT_IDS_SETTING, SCHEDULED_IDS_SETTING,
  CheckedGame, Miss, PlayerAccounts,
  checkGames, creditRows, dueRows, fetchRecentGames, groupMisses,
} from '@services/gameReview/recentGames';
import {
  BookMoveRecords, findHighlights, Highlight, RECORDS_SETTING, updateRecords,
} from '@services/gameReview/highlights';
import { MissModal, moveNumber } from './MissModal';
import { createStyles, useColors } from '@/theme';

interface RecentGamesPanelProps {
  navigation: any;
  onReviewGame: (gameId: string, color: RepertoireColor) => void;
}

const MAX_HIGHLIGHTS = 3;

export const bookMovesLabel = (count: number) => `${count} book move${count === 1 ? '' : 's'}`;

function describeHighlight(highlight: Highlight): string {
  return highlight.kind === 'record'
    ? `Your longest yet in the ${highlight.opening}: ${bookMovesLabel(highlight.bookMoves)}`
    : `You remembered ${moveNumber(highlight.ply)}${highlight.san}, missed on ${highlight.missedOn}`;
}

const opponent = ({ game, color }: CheckedGame) => (color === 'white' ? game.black : game.white);

export function RecentGamesPanel({ navigation, onReviewGame }: RecentGamesPanelProps) {
  const styles = useStyles();
  const colors = useColors();
  const repertoires = useStore(s => s.repertoires);
  const addUserGames = useStore(s => s.addUserGames);
  const updateLineStats = useStore(s => s.updateLineStats);

  const [accounts, setAccounts] = useState<PlayerAccounts>({});
  const [games, setGames] = useState<UserGame[]>([]);
  // The accounts the shown games were fetched with, not what is being typed
  const [checkedAccounts, setCheckedAccounts] = useState<PlayerAccounts>({});
  const [records, setRecords] = useState<BookMoveRecords>({});
  const [busy, setBusy] = useState(false);
  const [openMiss, setOpenMiss] = useState<Miss | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    (async () => {
      const saved = (await DatabaseService.getSetting<PlayerAccounts>(ACCOUNTS_SETTING)) ?? {};
      const ids = (await DatabaseService.getSetting<string[]>(RECENT_IDS_SETTING)) ?? [];
      const stored = await Promise.all(ids.map(id => DatabaseService.getUserGameById(id)));
      setRecords((await DatabaseService.getSetting<BookMoveRecords>(RECORDS_SETTING)) ?? {});
      setAccounts(saved);
      setCheckedAccounts(saved);
      setGames(stored.filter((g): g is UserGame => g !== null));
    })();
    return () => abort.current?.abort();
  }, []);

  const checked = useMemo(
    () => checkGames(games, checkedAccounts, repertoires),
    [games, checkedAccounts, repertoires]
  );
  const misses = useMemo(() => groupMisses(checked), [checked]);
  const gaps = checked.filter(c => c.outcome.kind === 'gap');
  const inBook = checked.filter(c => c.outcome.kind === 'prep-ended' || c.outcome.kind === 'followed');
  const highlights = useMemo(
    () => findHighlights(checked, records).slice(0, MAX_HIGHLIGHTS),
    [checked, records]
  );
  const totalBookMoves = checked.reduce((sum, c) => sum + c.bookMoves, 0);
  const remembered = checked.filter(c => c.bookMoves > 0 && c.outcome.kind !== 'missed').length;

  const updateTraining = async (results: CheckedGame[]) => {
    const done = new Set((await DatabaseService.getSetting<string[]>(SCHEDULED_IDS_SETTING)) ?? []);
    const now = new Date();
    const fresh = results.filter(c => !done.has(c.game.id));
    // Before the misses, so a line both played and forgotten ends up due
    for (const row of creditRows(fresh, useStore.getState().lineStats, now)) await updateLineStats(row);
    for (const miss of groupMisses(fresh)) {
      for (const row of dueRows(miss.outcome.lines, useStore.getState().lineStats, now)) {
        await updateLineStats(row);
      }
    }
    fresh
      .filter(c => c.outcome.kind === 'missed' || c.finished.length > 0)
      .forEach(c => done.add(c.game.id));
    await DatabaseService.saveSetting(SCHEDULED_IDS_SETTING, [...done].slice(-500));
  };

  const handleCheck = async () => {
    if (!accounts.lichess?.trim() && !accounts.chesscom?.trim()) {
      Alert.alert('Add an account', 'Enter your Lichess or Chess.com username.');
      return;
    }
    setBusy(true);
    abort.current = new AbortController();
    try {
      await DatabaseService.saveSetting(ACCOUNTS_SETTING, accounts);
      const fetched = await fetchRecentGames(accounts, abort.current.signal);
      await addUserGames(fetched);
      await DatabaseService.saveSetting(RECENT_IDS_SETTING, fetched.map(g => g.id));
      const results = checkGames(fetched, accounts, repertoires);
      await updateTraining(results);
      const saved = (await DatabaseService.getSetting<BookMoveRecords>(RECORDS_SETTING)) ?? {};
      const updated = updateRecords(saved, results);
      await DatabaseService.saveSetting(RECORDS_SETTING, updated);
      setRecords(updated);
      setCheckedAccounts(accounts);
      setGames(fetched);
    } catch (error) {
      if (!abort.current.signal.aborted) {
        Alert.alert('Could not check games', error instanceof Error ? error.message : String(error));
      }
    } finally {
      setBusy(false);
    }
  };

  const drill = (miss: Miss) => {
    setOpenMiss(null);
    navigation.navigate('TrainingSession', {
      repertoireId: miss.outcome.lines[0].repertoireId,
      selection: { kind: 'from-position', fen: miss.outcome.fen },
      order: 'depth-first',
      guidance: 'none',
    });
  };

  const gameRow = (entry: CheckedGame, detail: string) => (
    <TouchableOpacity
      key={entry.game.id}
      style={[styles.card, entry.bookMoves > 0 && styles.goodCard]}
      onPress={() => onReviewGame(entry.game.id, entry.color)}
    >
      {entry.bookMoves > 0 && <Text style={styles.cardTitle}>{bookMovesLabel(entry.bookMoves)}!</Text>}
      <Text style={styles.cardDetail}>{detail}</Text>
      <Text style={styles.cardSub}>vs {opponent(entry)} · {entry.game.date}</Text>
    </TouchableOpacity>
  );

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {(['lichess', 'chesscom'] as const).map(source => (
        <TextInput
          key={source}
          style={styles.input}
          placeholder={source === 'lichess' ? 'Lichess username' : 'Chess.com username'}
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          value={accounts[source] ?? ''}
          onChangeText={text => setAccounts(prev => ({ ...prev, [source]: text }))}
        />
      ))}
      <TouchableOpacity style={styles.check} onPress={handleCheck} disabled={busy}>
        {busy
          ? <ActivityIndicator color={colors.onAccent} />
          : <Text style={styles.checkText}>Check my last {RECENT_GAME_COUNT} games</Text>}
      </TouchableOpacity>

      {checked.length > 0 && (
        <View style={styles.summary}>
          <Text style={styles.summaryTitle}>
            {totalBookMoves > 0
              ? `You played ${bookMovesLabel(totalBookMoves)}!`
              : `${checked.length} games checked`}
          </Text>
          <Text style={styles.summaryText}>
            {totalBookMoves > 0
              ? `In ${remembered} of your last ${checked.length} games you found every move you had prepared.`
              : 'None of them reached your active repertoires.'}
          </Text>
          {highlights.map(highlight => (
            <Text key={`${highlight.game.id} ${describeHighlight(highlight)}`} style={styles.highlight}>
              ★ {describeHighlight(highlight)}
            </Text>
          ))}
        </View>
      )}

      {misses.length > 0 && <Text style={styles.heading}>Worth another look</Text>}
      {misses.map(miss => (
        <TouchableOpacity
          key={`${miss.color} ${miss.outcome.fen}`}
          style={[styles.card, styles.missCard]}
          onPress={() => setOpenMiss(miss)}
        >
          <Text style={styles.cardTitle}>
            You played {moveNumber(miss.outcome.ply)} {miss.outcome.played}
            {miss.games.length > 1 && `  ·  ${miss.games.length} games`}
          </Text>
          <Text style={styles.cardSub}>
            As {miss.color}
            {miss.outcome.ply > 0 && `, after ${moveNumber(miss.outcome.ply - 1)} ${miss.games[0].moves[miss.outcome.ply - 1]}`}
            {` · last on ${miss.games[0].date}`}
          </Text>
        </TouchableOpacity>
      ))}

      {inBook.length > 0 && <Text style={styles.heading}>In your book all the way</Text>}
      {inBook.map(entry => gameRow(entry, entry.outcome.kind === 'prep-ended'
        ? `To the end of your line, move ${Math.floor(entry.outcome.ply / 2) + 1}`
        : 'The whole game was in your repertoire'))}

      {gaps.length > 0 && <Text style={styles.heading}>New to your repertoire</Text>}
      {gaps.map(entry => entry.outcome.kind === 'gap'
        && gameRow(entry, `Then your opponent played ${moveNumber(entry.outcome.ply)} ${entry.outcome.played}`))}

      {openMiss && (
        <MissModal
          miss={openMiss}
          onClose={() => setOpenMiss(null)}
          onDrill={() => drill(openMiss)}
          onReviewGame={() => {
            setOpenMiss(null);
            onReviewGame(openMiss.games[0].id, openMiss.color);
          }}
        />
      )}
    </ScrollView>
  );
}

const useStyles = createStyles(colors => ({
  content: { padding: 12, gap: 8 },
  input: { backgroundColor: colors.surface, color: colors.text, borderRadius: 10, padding: 12, fontSize: 15 },
  check: { backgroundColor: colors.accent, borderRadius: 10, padding: 14, alignItems: 'center' },
  checkText: { color: colors.onAccent, fontSize: 15, fontWeight: '600' },
  summary: { backgroundColor: colors.successTint, borderRadius: 10, padding: 14, gap: 4 },
  summaryTitle: { color: colors.text, fontSize: 20, fontWeight: '700' },
  summaryText: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  highlight: { color: colors.successText, fontSize: 14, lineHeight: 20, marginTop: 2 },
  heading: { color: colors.text, fontSize: 16, fontWeight: '600', marginTop: 8 },
  card: { backgroundColor: colors.surface, borderRadius: 10, padding: 12 },
  missCard: { borderLeftWidth: 3, borderLeftColor: colors.dangerText },
  goodCard: { borderLeftWidth: 3, borderLeftColor: colors.successText },
  cardDetail: { color: colors.text, fontSize: 13, marginTop: 1 },
  cardTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  cardSub: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
}));

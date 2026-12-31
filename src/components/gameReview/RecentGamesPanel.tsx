import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, InteractionManager, Keyboard, ScrollView, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { useStore } from '@store';
import { RepertoireColor } from '@types';
import { CheckedGame, Miss, PlayerAccounts, checkGames, groupMisses } from '@services/gameReview/recentGames';
import { updateMyGames } from '@services/gameReview/updateGames';
import { findHighlights, Highlight } from '@services/gameReview/highlights';
import { MissModal, moveNumber } from './MissModal';
import { runInBackground } from '@services/background/backgroundWork';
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
  const accounts = useStore(s => s.playerAccounts);
  const games = useStore(s => s.recentGames);
  const records = useStore(s => s.bookMoveRecords);
  const busy = useStore(s => s.updatingGames);

  /** The usernames being typed, or null while the saved ones stand. */
  const [draft, setDraft] = useState<PlayerAccounts | null>(null);
  const [openMiss, setOpenMiss] = useState<Miss | null>(null);
  const abort = useRef<AbortController | null>(null);
  const savedNames = Object.values(accounts).filter(name => name?.trim());
  const editing = draft !== null || savedNames.length === 0;

  useEffect(() => () => abort.current?.abort(), []);

  // Replaying the games takes a moment, so the screen opens first
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    const task = InteractionManager.runAfterInteractions(() => setOpened(true));
    return () => task.cancel();
  }, []);
  const checked = useMemo(
    () => (opened ? checkGames(games, accounts, repertoires) : []),
    [opened, games, accounts, repertoires]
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

  const handleUpdate = async () => {
    const wanted = draft ?? accounts;
    if (!wanted.lichess?.trim() && !wanted.chesscom?.trim()) {
      Alert.alert('Add an account', 'Enter your Lichess or Chess.com username.');
      return;
    }
    Keyboard.dismiss();
    const controller = new AbortController();
    abort.current = controller;
    try {
      await runInBackground('Updating games', () => updateMyGames(wanted, controller.signal));
      setDraft(null);
    } catch (error) {
      if (!controller.signal.aborted) {
        Alert.alert('Could not update', error instanceof Error ? error.message : String(error));
      }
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
      {editing ? (['lichess', 'chesscom'] as const).map(source => (
        <TextInput
          key={source}
          style={styles.input}
          placeholder={source === 'lichess' ? 'Lichess username' : 'Chess.com username'}
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          value={(draft ?? accounts)[source] ?? ''}
          onChangeText={text => setDraft(prev => ({ ...(prev ?? accounts), [source]: text }))}
        />
      )) : (
        <TouchableOpacity style={styles.accounts} onPress={() => setDraft(accounts)} accessibilityLabel="Change accounts">
          <Text style={styles.accountNames} numberOfLines={1}>{savedNames.join(' · ')}</Text>
          <Text style={styles.change}>Change</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity style={styles.check} onPress={handleUpdate} disabled={busy}>
        {busy
          ? <ActivityIndicator color={colors.onAccent} />
          : <Text style={styles.checkText}>Update</Text>}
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
  accounts: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4, paddingVertical: 6 },
  accountNames: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' },
  change: { color: colors.accentText, fontSize: 13, fontWeight: '600' },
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

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity,
} from 'react-native';
import { useStore } from '@store';
import { DatabaseService } from '@services/database/DatabaseService';
import { RepertoireColor, UserGame } from '@types';
import {
  ACCOUNTS_SETTING, RECENT_GAME_COUNT, RECENT_IDS_SETTING, SCHEDULED_IDS_SETTING,
  CheckedGame, Miss, PlayerAccounts,
  checkGames, dueRows, fetchRecentGames, groupMisses,
} from '@services/gameReview/recentGames';
import { MissModal, moveNumber } from './MissModal';

interface RecentGamesPanelProps {
  navigation: any;
  onReviewGame: (gameId: string, color: RepertoireColor) => void;
}

const opponent = ({ game, color }: CheckedGame) => (color === 'white' ? game.black : game.white);

export function RecentGamesPanel({ navigation, onReviewGame }: RecentGamesPanelProps) {
  const repertoires = useStore(s => s.repertoires);
  const addUserGames = useStore(s => s.addUserGames);
  const updateLineStats = useStore(s => s.updateLineStats);

  const [accounts, setAccounts] = useState<PlayerAccounts>({});
  const [games, setGames] = useState<UserGame[]>([]);
  // The accounts the shown games were fetched with, not what is being typed
  const [checkedAccounts, setCheckedAccounts] = useState<PlayerAccounts>({});
  const [busy, setBusy] = useState(false);
  const [openMiss, setOpenMiss] = useState<Miss | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    (async () => {
      const saved = (await DatabaseService.getSetting<PlayerAccounts>(ACCOUNTS_SETTING)) ?? {};
      const ids = (await DatabaseService.getSetting<string[]>(RECENT_IDS_SETTING)) ?? [];
      const stored = await Promise.all(ids.map(id => DatabaseService.getUserGameById(id)));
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
  const ended = checked.filter(c => c.outcome.kind === 'prep-ended');
  const followed = checked.filter(c => c.outcome.kind === 'followed').length;

  const scheduleMisses = async (results: CheckedGame[]) => {
    const done = new Set((await DatabaseService.getSetting<string[]>(SCHEDULED_IDS_SETTING)) ?? []);
    const now = new Date();
    const fresh = results.filter(c => c.outcome.kind === 'missed' && !done.has(c.game.id));
    for (const miss of groupMisses(fresh)) {
      for (const row of dueRows(miss.outcome.lines, useStore.getState().lineStats, now)) {
        await updateLineStats(row);
      }
    }
    fresh.forEach(c => done.add(c.game.id));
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
      await scheduleMisses(checkGames(fetched, accounts, repertoires));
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
      style={styles.card}
      onPress={() => onReviewGame(entry.game.id, entry.color)}
    >
      <Text style={styles.cardTitle}>{detail}</Text>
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
          placeholderTextColor="#777"
          autoCapitalize="none"
          autoCorrect={false}
          value={accounts[source] ?? ''}
          onChangeText={text => setAccounts(prev => ({ ...prev, [source]: text }))}
        />
      ))}
      <TouchableOpacity style={styles.check} onPress={handleCheck} disabled={busy}>
        {busy
          ? <ActivityIndicator color="#fff" />
          : <Text style={styles.checkText}>Check my last {RECENT_GAME_COUNT} games</Text>}
      </TouchableOpacity>

      {checked.length > 0 && (
        <Text style={styles.summary}>
          {checked.length} games checked · {followed} stayed in your repertoire
        </Text>
      )}

      {misses.length > 0 && <Text style={styles.heading}>You left your prep</Text>}
      {misses.map(miss => (
        <TouchableOpacity
          key={`${miss.color} ${miss.outcome.fen}`}
          style={[styles.card, styles.missCard]}
          onPress={() => setOpenMiss(miss)}
        >
          <Text style={styles.cardTitle}>
            {moveNumber(miss.outcome.ply)} {miss.outcome.played}
            {miss.games.length > 1 && `  ·  ${miss.games.length} games`}
          </Text>
          <Text style={styles.cardSub}>
            As {miss.color}
            {miss.outcome.ply > 0 && `, after ${moveNumber(miss.outcome.ply - 1)} ${miss.games[0].moves[miss.outcome.ply - 1]}`}
            {` · last on ${miss.games[0].date}`}
          </Text>
        </TouchableOpacity>
      ))}

      {gaps.length > 0 && <Text style={styles.heading}>Not covered yet</Text>}
      {gaps.map(entry => entry.outcome.kind === 'gap'
        && gameRow(entry, `Opponent played ${moveNumber(entry.outcome.ply)} ${entry.outcome.played}`))}

      {ended.length > 0 && <Text style={styles.heading}>Your lines ran out</Text>}
      {ended.map(entry => entry.outcome.kind === 'prep-ended'
        && gameRow(entry, `Prepared up to move ${Math.floor(entry.outcome.ply / 2) + 1}`))}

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

const styles = StyleSheet.create({
  content: { padding: 12, gap: 8 },
  input: { backgroundColor: '#2a2a2a', color: '#fff', borderRadius: 6, padding: 12, fontSize: 15 },
  check: { backgroundColor: '#4a9eff', borderRadius: 6, padding: 14, alignItems: 'center' },
  checkText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  summary: { color: '#999', fontSize: 13 },
  heading: { color: '#e0e0e0', fontSize: 16, fontWeight: '600', marginTop: 8 },
  card: { backgroundColor: '#2a2a2a', borderRadius: 6, padding: 12 },
  missCard: { borderLeftWidth: 3, borderLeftColor: '#f44336' },
  cardTitle: { color: '#fff', fontSize: 15, fontWeight: '600' },
  cardSub: { color: '#999', fontSize: 12, marginTop: 2 },
});

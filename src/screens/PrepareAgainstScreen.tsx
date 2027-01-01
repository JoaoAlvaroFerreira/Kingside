/**
 * PrepareAgainstScreen - saved preparation against specific opponents.
 *
 * An opponent profile is an opening book like any other; what makes it preparation is that
 * it is read on its own (never mixed into the Master statistics) and always filtered to
 * that player's own choices. Opening one goes to the analysis board with an extra tab
 * showing their moves and games from the position in front of you — alongside Find
 * Position, which is already telling you which of your own chapters cover it.
 */

import React, { useCallback, useState } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView, Alert, ActivityIndicator,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { BookRecord, HeroColor } from '@types';
import { bookErrorText } from '@services/books/bookErrors';
import { BookService, PendingBuild } from '@services/books/BookService';
import { BookBuilder } from '@services/books/BookBuilder';
import { useBookJob } from '@services/books/bookJob';
import { useKeepAwakeWhile } from '@hooks/useKeepAwakeWhile';
import { ProLabel, ProTouchable } from '@components/tiers/ProLock';
import { reportBackgroundProgress, runInBackground } from '@services/background/backgroundWork';
import { createStyles, useColors } from '@/theme';

interface Props {
  navigation: any;
}

export default function PrepareAgainstScreen({ navigation }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const [opponents, setOpponents] = useState<BookRecord[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  useKeepAwakeWhile(busy !== null);

  const job = useBookJob();
  const downloading = job?.kind === 'opponent';
  const [pending, setPending] = useState<PendingBuild | null>(null);

  const load = useCallback(() => {
    BookService.listBooks('opponent').then(setOpponents);
    BookService.getPendingBuild().then(build => setPending(build?.kind === 'opponent' ? build : null));
  }, []);

  // Refresh on focus: an opponent added on the build screen must appear on the way back.
  useFocusEffect(useCallback(() => { load(); }, [load, downloading]));

  const addOpponent = () => {
    navigation.navigate('BuildBook', { kind: 'opponent' });
  };

  /**
   * Open the board prepared for one colour.
   *
   * The colour is chosen here rather than inferred on the board, because a player's book
   * holds both of their colours: without picking one, their arrows alternate every ply
   * between what they play as White and what they answer as Black, which is preparation
   * for two different opponents at once. `opponentColour` is the colour *they* had, so
   * you take the other one.
   */
  const openOpponent = (book: BookRecord, opponentColor: HeroColor) => {
    navigation.navigate('Main', {
      screen: 'Analysis',
      params: { opponentBookId: book.id, opponentName: book.name, opponentColor },
    });
  };

  /**
   * Add over-the-board games from a PGN.
   *
   * No public API hands you an arbitrary player's OTB games, so they arrive as a file the
   * user already has. They merge into the same profile rather than becoming a second
   * entry — one opponent is one profile, whatever the games' origin.
   */
  const addOtbGames = async (book: BookRecord) => {
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets?.length) return;

      setBusy(book.id);
      const pgn = await FileSystem.readAsStringAsync(picked.assets[0].uri);
      const controller = new AbortController();
      const result = await runInBackground('Adding games', () => BookBuilder.addGamesFromPgn(
        book, pgn, p => reportBackgroundProgress(p.phase, p.periodsDone, p.periodsTotal), controller.signal
      ));
      setBusy(null);
      load();

      Alert.alert(
        'Games Added',
        `${result.newGames.toLocaleString()} games added to ${book.name}\n` +
        `${result.newPositions.toLocaleString()} new positions`
      );
    } catch (error: any) {
      setBusy(null);
      Alert.alert(
        'Could Not Add Games',
        bookErrorText(error, 'opponent')
      );
    }
  };

  /**
   * Re-index from the games already stored, so improvements to how books are built reach an
   * existing profile without fetching the account again.
   */
  const rebuild = (book: BookRecord) => {
    Alert.alert(
      'Rebuild Index?',
      `Re-reads the ${book.gameCount.toLocaleString()} games already stored for ${book.name}. ` +
      'Nothing is downloaded. Larger profiles take a few minutes.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Rebuild',
          onPress: async () => {
            setBusy(book.id);
            try {
              const controller = new AbortController();
              const result = await runInBackground('Rebuilding index', () => BookBuilder.rebuildIndex(
                book, p => reportBackgroundProgress(p.phase, p.periodsDone, p.periodsTotal), controller.signal
              ));
              setBusy(null);
              load();
              Alert.alert(
                'Index Rebuilt',
                `${result.newPositions.toLocaleString()} positions · ${Math.round(result.seconds)}s`
              );
            } catch (error: any) {
              setBusy(null);
              Alert.alert(
                'Rebuild Failed',
                bookErrorText(error, 'opponent')
              );
            }
          },
        },
      ]
    );
  };

  const removeOpponent = (book: BookRecord) => {
    Alert.alert('Remove Opponent', `Delete the preparation for "${book.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await BookService.deleteBook(book.id);
          load();
        },
      },
    ]);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {(downloading || pending) && (
        <TouchableOpacity
          style={styles.download}
          onPress={() => navigation.navigate('BuildBook', { kind: 'opponent', resume: true })}
        >
          <View style={styles.downloadText}>
            <Text style={styles.cardName}>{downloading ? 'Downloading games' : 'Unfinished download'}</Text>
            <Text style={styles.cardMeta}>{downloading ? job.progress.phase : pending?.displayName}</Text>
          </View>
          {downloading
            ? <ActivityIndicator size="small" color={colors.accentText} />
            : <Text style={styles.actionText}>Resume</Text>}
        </TouchableOpacity>
      )}

      {opponents.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No opponents yet</Text>
        </View>
      ) : (
        opponents.map(book => (
          <View key={book.id} style={styles.card}>
            <View style={styles.cardMain}>
              <Text style={styles.cardName}>{book.name}</Text>
              <Text style={styles.cardMeta}>
                {book.gameCount.toLocaleString()} games ·{' '}
                {book.positionCount.toLocaleString()} positions
              </Text>
            </View>
            <View style={styles.prepRow}>
              <TouchableOpacity
                style={[styles.prep, styles.prepWhite]}
                onPress={() => openOpponent(book, 'b')}
              >
                <Text style={styles.prepWhiteText}>Prepare as White</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.prep, styles.prepBlack]}
                onPress={() => openOpponent(book, 'w')}
              >
                <Text style={styles.prepBlackText}>Prepare as Black</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.cardActions}>
              {busy === book.id || job?.bookId === book.id ? (
                <ActivityIndicator size="small" color={colors.accentText} />
              ) : (
                <>
                  <TouchableOpacity
                    style={styles.action}
                    onPress={() => navigation.navigate('OpponentSummary', { bookId: book.id, name: book.name })}
                  >
                    <Text style={styles.actionText}>Summary</Text>
                  </TouchableOpacity>
                  <ProTouchable
                    feature="prepareAgainst"
                    style={styles.action}
                    onPress={() => navigation.navigate('BuildBook', { refreshBookId: book.id })}
                  >
                    <ProLabel feature="prepareAgainst" style={styles.actionText}>Refresh</ProLabel>
                  </ProTouchable>
                  <ProTouchable feature="prepareAgainst" style={styles.action} onPress={() => addOtbGames(book)}>
                    <ProLabel feature="prepareAgainst" style={styles.actionText}>Add OTB PGN</ProLabel>
                  </ProTouchable>
                  <TouchableOpacity style={styles.action} onPress={() => rebuild(book)}>
                    <Text style={styles.actionText}>Rebuild</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.remove} onPress={() => removeOpponent(book)}>
                    <Text style={styles.removeText}>Delete</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>
        ))
      )}

      <ProTouchable feature="prepareAgainst" style={styles.addButton} onPress={addOpponent}>
        <ProLabel feature="prepareAgainst" style={styles.addButtonText}>+ Add Opponent</ProLabel>
      </ProTouchable>
    </ScrollView>
  );
}

const useStyles = createStyles(colors => ({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 48 },
  empty: {
    backgroundColor: colors.surface, borderRadius: 12, padding: 24, alignItems: 'center',
    marginBottom: 16,
  },
  emptyTitle: { color: colors.text, fontSize: 16, fontWeight: '600', marginBottom: 8 },
  card: {
    backgroundColor: colors.surface, borderRadius: 12, padding: 16, marginBottom: 10,
    borderLeftWidth: 3, borderLeftColor: colors.warningText,
  },
  download: {
    flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface,
    borderRadius: 12, padding: 16, marginBottom: 10,
  },
  downloadText: { flex: 1 },
  cardMain: { marginBottom: 12 },
  prepRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  prep: { flex: 1, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  prepWhite: { backgroundColor: '#e8e6e3' },
  prepWhiteText: { color: '#1c1c1e', fontSize: 14, fontWeight: '600' },
  prepBlack: { backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  prepBlackText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  cardName: { color: colors.text, fontSize: 17, fontWeight: '600', marginBottom: 4 },
  cardMeta: { color: colors.textMuted, fontSize: 13 },
  // Four actions do not fit one phone-width row, and the last of them — Delete — was the
  // one pushed off the edge.
  cardActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  action: {
    backgroundColor: colors.surfaceRaised, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8,
  },
  actionText: { color: colors.accentText, fontSize: 13, fontWeight: '600' },
  remove: {
    backgroundColor: colors.dangerTint, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8,
  },
  removeText: { color: colors.dangerText, fontSize: 13, fontWeight: '600' },
  addButton: {
    backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 16,
    alignItems: 'center', marginTop: 12,
  },
  addButtonText: { color: colors.onAccent, fontSize: 16, fontWeight: '600' },
}));

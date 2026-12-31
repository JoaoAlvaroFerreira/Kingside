/**
 * GameReviewDashboardScreen - Dashboard for game review with status tracking
 */

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  Platform,
  Alert,
  Modal,
} from 'react-native';
import { useStore } from '@store';
import { DatabaseService } from '@services/database/DatabaseService';
import { UserGame } from '@types';
import { RecentGamesPanel } from '@components/gameReview/RecentGamesPanel';
import { ACCOUNTS_SETTING, PlayerAccounts, playerColor } from '@services/gameReview/recentGames';
import { savedGameColor } from '@services/games/myGame';
import { reportBackgroundProgress, runInBackground } from '@services/background/backgroundWork';
import { useKeepAwakeWhile } from '@hooks/useKeepAwakeWhile';
import { useFocusEffect } from '@react-navigation/native';
import { Icon } from '@components/Icon';
import { createStyles, useColors } from '@/theme';

interface GameReviewDashboardScreenProps {
  navigation: any;
}

type FilterTab = 'all' | 'reviewed' | 'unreviewed';

export default function GameReviewDashboardScreen({ navigation }: GameReviewDashboardScreenProps) {
  const styles = useStyles();
  const colors = useColors();
  const userGamesCount = useStore(s => s.userGamesCount);
  const gameReviewStatuses = useStore(s => s.gameReviewStatuses);
  const userName = useStore(s => s.userName);
  const startGameReview = useStore(s => s.startGameReview);
  const isAnalyzing = useStore(s => s.isAnalyzing);
  const analysisProgress = useStore(s => s.analysisProgress);
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [view, setView] = useState<'recent' | 'games'>('recent');
  const [startingReview, setStartingReview] = useState(false);
  const [colorPromptGameId, setColorPromptGameId] = useState<string | null>(null);
  const [allLoadedGames, setAllLoadedGames] = useState<UserGame[]>([]);
  const [currentPage, setCurrentPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [isLoadingGames, setIsLoadingGames] = useState(false);
  const pendingGameId = useRef<string | null>(null);

  useKeepAwakeWhile(isAnalyzing);
  useEffect(() => {
    if (!analysisProgress) return;
    const { phase, current, total } = analysisProgress;
    reportBackgroundProgress(phase, current, total);
  }, [analysisProgress]);

  // Navigate to GameReview once analysis completes
  useEffect(() => {
    if (!isAnalyzing && pendingGameId.current) {
      const gameId = pendingGameId.current;
      pendingGameId.current = null;
      setStartingReview(false);
      navigation.navigate('GameReview', { gameId });
    }
  }, [isAnalyzing, navigation]);

  const loadGames = async (page: number, replace: boolean) => {
    if (isLoadingGames) return;
    setIsLoadingGames(true);
    try {
      const result = await DatabaseService.getUserGames(page);
      setAllLoadedGames(prev => replace ? result.items : [...prev, ...result.items]);
      setHasMore(result.hasMore);
      setCurrentPage(page);
    } catch (error) {
      console.error('Failed to load games:', error);
    } finally {
      setIsLoadingGames(false);
    }
  };

  const loadMoreGames = () => {
    if (hasMore && !isLoadingGames) {
      loadGames(currentPage + 1, false);
    }
  };

  // Initial load + refresh on focus
  useEffect(() => {
    loadGames(0, true);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadGames(0, true);
    }, [])
  );

  // Filter loaded games by review status
  const reviewedIds = useMemo(
    () => new Set(gameReviewStatuses.filter(s => s.reviewed).map(s => s.gameId)),
    [gameReviewStatuses]
  );

  const games = useMemo(() => {
    switch (filterTab) {
      case 'reviewed':
        return allLoadedGames.filter(g => reviewedIds.has(g.id));
      case 'unreviewed':
        return allLoadedGames.filter(g => !reviewedIds.has(g.id));
      default:
        return allLoadedGames;
    }
  }, [allLoadedGames, filterTab, reviewedIds]);

  const stats = useMemo(() => ({
    total: userGamesCount,
    reviewed: allLoadedGames.filter(g => reviewedIds.has(g.id)).length,
    unreviewed: allLoadedGames.filter(g => !reviewedIds.has(g.id)).length,
  }), [allLoadedGames, reviewedIds, userGamesCount]);

  const handleColorSelected = async (gameId: string, color: 'white' | 'black') => {
    setColorPromptGameId(null);
    setStartingReview(true);
    pendingGameId.current = gameId;
    try {
      await runInBackground('Reviewing game', () => startGameReview(gameId, color));
    } catch (error) {
      pendingGameId.current = null;
      console.error('Failed to start review:', error);
      const errorMsg = error instanceof Error ? error.message : 'Unknown error occurred';
      if (Platform.OS === 'web') {
        window.alert(`Failed to start review: ${errorMsg}`);
      } else {
        Alert.alert('Error', `Failed to start review: ${errorMsg}`);
      }
      setStartingReview(false);
    }
  };

  const handleStartReviewAll = async () => {
    const unreviewedGames = games.filter(g => {
      const status = gameReviewStatuses.find(s => s.gameId === g.id);
      return !status || !status.reviewed;
    });

    if (unreviewedGames.length === 0) {
      return;
    }

    await handleReviewGame(unreviewedGames[0].id);
  };

  const handleReviewGame = async (gameId: string) => {
    const game = games.find(g => g.id === gameId);
    const accounts = await DatabaseService.getSetting<PlayerAccounts>(ACCOUNTS_SETTING);
    const color = game && (playerColor(game, accounts ?? {}) ?? savedGameColor(game, userName));
    if (color) await handleColorSelected(gameId, color);
    else setColorPromptGameId(gameId);
  };

  const getStatus = (gameId: string) => {
    return gameReviewStatuses.find(s => s.gameId === gameId);
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Game Review</Text>
        {view === 'games' && <TouchableOpacity
          style={[styles.startButton, stats.unreviewed === 0 && styles.startButtonDisabled]}
          onPress={handleStartReviewAll}
          disabled={stats.unreviewed === 0 || startingReview || isAnalyzing}
        >
          {startingReview ? (
            <ActivityIndicator size="small" color={colors.onAccent} />
          ) : (
            <Text style={styles.startButtonText}>Start Review ({stats.unreviewed})</Text>
          )}
        </TouchableOpacity>}
      </View>

      {/* Analysis Loading Overlay */}
      {isAnalyzing && (
        <View style={styles.analysisOverlay}>
          <ActivityIndicator size="large" color={colors.accentText} />
          {analysisProgress && (
            <>
              <Text style={styles.analysisPhase}>{analysisProgress.phase}</Text>
              {analysisProgress.total > 0 && (
                <>
                  <Text style={styles.analysisCount}>
                    {analysisProgress.current} / {analysisProgress.total}
                  </Text>
                  <Text style={styles.analysisPercent}>
                    {Math.round((analysisProgress.current / analysisProgress.total) * 100)}%
                  </Text>
                </>
              )}
            </>
          )}
        </View>
      )}

      {!isAnalyzing && (
        <View style={styles.tabs}>
          {(['recent', 'games'] as const).map(id => (
            <TouchableOpacity
              key={id}
              style={[styles.tab, view === id && styles.tabActive]}
              onPress={() => setView(id)}
            >
              <Text style={[styles.tabText, view === id && styles.tabTextActive]}>
                {id === 'recent' ? 'Recent games' : 'All games'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {!isAnalyzing && view === 'recent' && (
        <RecentGamesPanel navigation={navigation} onReviewGame={handleColorSelected} />
      )}

      {/* Stats */}
      {!isAnalyzing && view === 'games' && (
        <View style={styles.statsContainer}>
          <View style={styles.statItem}>
            <Text style={styles.statValue}>{stats.total}</Text>
            <Text style={styles.statLabel}>Total</Text>
          </View>
          <View style={styles.statItem}>
            <Text style={[styles.statValue, styles.reviewedColor]}>{stats.reviewed}</Text>
            <Text style={styles.statLabel}>Reviewed</Text>
          </View>
          <View style={styles.statItem}>
            <Text style={[styles.statValue, styles.unreviewedColor]}>{stats.unreviewed}</Text>
            <Text style={styles.statLabel}>Unreviewed</Text>
          </View>
        </View>
      )}

      {/* Filter Tabs */}
      {!isAnalyzing && view === 'games' && (
        <View style={styles.tabs}>
          <TouchableOpacity
            style={[styles.tab, filterTab === 'all' && styles.tabActive]}
            onPress={() => setFilterTab('all')}
          >
            <Text style={[styles.tabText, filterTab === 'all' && styles.tabTextActive]}>
              All ({stats.total})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, filterTab === 'reviewed' && styles.tabActive]}
            onPress={() => setFilterTab('reviewed')}
          >
            <Text style={[styles.tabText, filterTab === 'reviewed' && styles.tabTextActive]}>
              Reviewed ({stats.reviewed})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, filterTab === 'unreviewed' && styles.tabActive]}
            onPress={() => setFilterTab('unreviewed')}
          >
            <Text style={[styles.tabText, filterTab === 'unreviewed' && styles.tabTextActive]}>
              Unreviewed ({stats.unreviewed})
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Game List */}
      {!isAnalyzing && view === 'games' && (
        <>
          {isLoadingGames ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={colors.accentText} />
              <Text style={styles.loadingText}>Loading games...</Text>
            </View>
          ) : (
            <FlatList
              style={styles.list}
              contentContainerStyle={styles.listContent}
              data={games}
              keyExtractor={(item) => item.id}
              onEndReached={loadMoreGames}
              onEndReachedThreshold={0.5}
              ListEmptyComponent={
                <View style={styles.emptyContainer}>
                  <Text style={styles.emptyText}>No games found</Text>
                </View>
              }
              ListFooterComponent={
                isLoadingGames && currentPage > 0 ? (
                  <View style={styles.loadingFooter}>
                    <ActivityIndicator size="small" color={colors.accentText} />
                    <Text style={styles.loadingFooterText}>Loading more games...</Text>
                  </View>
                ) : null
              }
              renderItem={({ item: game }) => {
                const status = getStatus(game.id);
                return (
                  <TouchableOpacity
                    style={styles.gameCard}
                    onPress={() => handleReviewGame(game.id)}
                  >
                    <View style={styles.gameHeader}>
                      <View style={styles.gameInfo}>
                        <Text style={styles.gameOpponent}>
                          {game.white} vs {game.black}
                        </Text>
                        <Text style={styles.gameDate}>{game.date}</Text>
                      </View>
                      {status?.reviewed && (
                        <View style={styles.reviewedBadge}>
                          <Icon name="check" color={colors.onFill} size={14} strokeWidth={3} />
                        </View>
                      )}
                    </View>
                    <View style={styles.gameDetails}>
                      <Text style={styles.gameResult}>{game.result}</Text>
                      {game.event && <Text style={styles.gameEvent}>{game.event}</Text>}
                    </View>
                    {status?.reviewed && (
                      <View style={styles.gameStats}>
                        <Text style={styles.gameStatText}>
                          {status.keyMovesCount} key moves
                        </Text>
                        {status.followedRepertoire && (
                          <Text style={styles.repertoireMatch}>Followed repertoire</Text>
                        )}
                      </View>
                    )}
                  </TouchableOpacity>
                );
              }}
            />
          )}
        </>
      )}

      {/* Color Selection Modal */}
      <Modal
        visible={colorPromptGameId !== null}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setColorPromptGameId(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Select Your Color</Text>
            {colorPromptGameId && (() => {
              const game = games.find(g => g.id === colorPromptGameId);
              return game ? (
                <View style={styles.modalGameInfo}>
                  <Text style={styles.modalPlayerText}>White: {game.white}</Text>
                  <Text style={styles.modalPlayerText}>Black: {game.black}</Text>
                </View>
              ) : null;
            })()}
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, styles.whiteButton]}
                onPress={() => colorPromptGameId && handleColorSelected(colorPromptGameId, 'white')}
              >
                <Text style={[styles.modalButtonText, styles.whiteButtonText]}>Review as White</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.blackButton]}
                onPress={() => colorPromptGameId && handleColorSelected(colorPromptGameId, 'black')}
              >
                <Text style={[styles.modalButtonText, styles.blackButtonText]}>Review as Black</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={styles.modalCancelButton}
              onPress={() => setColorPromptGameId(null)}
            >
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  startButton: {
    backgroundColor: colors.accent,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    minWidth: 110,
    alignItems: 'center',
  },
  startButtonDisabled: {
    backgroundColor: colors.control,
  },
  startButtonText: {
    color: colors.onAccent,
    fontSize: 11,
    fontWeight: '600',
  },
  analysisOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
  },
  analysisPhase: {
    color: colors.accentText,
    fontSize: 14,
    fontWeight: '600',
    marginTop: 16,
    textAlign: 'center',
  },
  analysisCount: {
    color: colors.text,
    fontSize: 14,
    marginTop: 8,
  },
  analysisPercent: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },
  statsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  statItem: {
    alignItems: 'center',
  },
  statValue: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  reviewedColor: {
    color: colors.successText,
  },
  unreviewedColor: {
    color: colors.warningText,
  },
  statLabel: {
    fontSize: 10,
    color: colors.textSecondary,
    marginTop: 2,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: {
    borderBottomColor: colors.accent,
  },
  tabText: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  tabTextActive: {
    color: colors.accentText,
    fontWeight: '600',
  },
  list: {
    flex: 1,
  },
  listContent: {
    padding: 8,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingTop: 60,
  },
  emptyText: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 8,
  },
  gameCard: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  gameHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 4,
  },
  gameInfo: {
    flex: 1,
  },
  gameOpponent: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 2,
  },
  gameDate: {
    fontSize: 10,
    color: colors.textSecondary,
  },
  reviewedBadge: {
    backgroundColor: colors.success,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gameDetails: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  gameResult: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.text,
  },
  gameEvent: {
    fontSize: 10,
    color: colors.textSecondary,
  },
  gameStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  gameStatText: {
    fontSize: 10,
    color: colors.textSecondary,
  },
  repertoireMatch: {
    fontSize: 10,
    color: colors.successText,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: colors.backdrop,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  modalContent: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 10,
    width: '100%',
    maxWidth: 320,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 12,
    textAlign: 'center',
  },
  modalGameInfo: {
    backgroundColor: colors.background,
    borderRadius: 10,
    padding: 8,
    marginBottom: 12,
  },
  modalPlayerText: {
    fontSize: 12,
    color: colors.textSecondary,
    marginBottom: 2,
  },
  modalButtons: {
    gap: 8,
    marginBottom: 10,
  },
  modalButton: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  whiteButton: {
    backgroundColor: '#f0f0f0',
  },
  blackButton: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modalButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },
  whiteButtonText: {
    color: '#1e1e1e',
  },
  blackButtonText: {
    color: colors.text,
  },
  modalCancelButton: {
    paddingVertical: 6,
    alignItems: 'center',
  },
  modalCancelText: {
    fontSize: 12,
    color: colors.textMuted,
  },
  loadingFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    gap: 8,
  },
  loadingFooterText: {
    color: colors.textSecondary,
    fontSize: 11,
  },
}));

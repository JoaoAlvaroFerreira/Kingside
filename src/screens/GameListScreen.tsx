import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, TouchableOpacity, FlatList, Alert, Platform, ActivityIndicator } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { useStore } from '@store';
import { UserGame, MasterGame } from '@types';
import { DatabaseService } from '@services/database/DatabaseService';
import { useFocusEffect } from '@react-navigation/native';
import { runInBackground } from '@services/background/backgroundWork';
import { updateMyGames } from '@services/gameReview/updateGames';
import { createStyles, useColors } from '@/theme';

interface GameListScreenProps {
  navigation: any;
}

type TabType = 'my-games' | 'master-games';

interface LoadedGames {
  items: (UserGame | MasterGame)[];
  page: number;
  hasMore: boolean;
}

export default function GameListScreen({ navigation }: GameListScreenProps) {
  const styles = useStyles();
  const colors = useColors();
  const [activeTab, setActiveTab] = useState<TabType>('my-games');
  const [lists, setLists] = useState<Partial<Record<TabType, LoadedGames>>>({});
  const loading = useRef(new Set<TabType>());
  const [isRefreshing, setIsRefreshing] = useState(false);
  /** What the last update brought, until the screen is left. */
  const [updated, setUpdated] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const accounts = useStore(s => s.playerAccounts);
  const updating = useStore(s => s.updatingGames);
  const userGamesCount = useStore(s => s.userGamesCount);
  const masterGamesCount = useStore(s => s.masterGamesCount);
  const deleteUserGame = useStore(s => s.deleteUserGame);
  const deleteMasterGame = useStore(s => s.deleteMasterGame);
  const deleteAllUserGames = useStore(s => s.deleteAllUserGames);
  const deleteAllMasterGames = useStore(s => s.deleteAllMasterGames);
  const refreshUserGamesCount = useStore(s => s.refreshUserGamesCount);
  const refreshMasterGamesCount = useStore(s => s.refreshMasterGamesCount);

  const totalCount = activeTab === 'my-games' ? userGamesCount : masterGamesCount;

  const list = lists[activeTab];
  const games = list?.items ?? [];

  const loadGames = async (tab: TabType, page: number) => {
    if (loading.current.has(tab)) return;
    loading.current.add(tab);
    try {
      const { items, hasMore } = tab === 'my-games'
        ? await DatabaseService.getUserGames(page)
        : await DatabaseService.getMasterGames(page);
      setLists(prev => ({
        ...prev,
        [tab]: { items: page === 0 ? items : [...(prev[tab]?.items ?? []), ...items], page, hasMore },
      }));
    } catch (error) {
      console.error('Failed to load games:', error);
    } finally {
      loading.current.delete(tab);
    }
  };

  // Only when games came or went: each tab keeps its list, so coming back shows it at once
  useEffect(() => { void loadGames('my-games', 0); }, [userGamesCount]);
  useEffect(() => { void loadGames('master-games', 0); }, [masterGamesCount]);

  useFocusEffect(useCallback(() => () => setUpdated(null), []));
  useEffect(() => () => abort.current?.abort(), []);

  const refreshGames = async () => {
    setIsRefreshing(true);
    await (activeTab === 'my-games' ? refreshUserGamesCount() : refreshMasterGamesCount());
    await loadGames(activeTab, 0);
    setIsRefreshing(false);
  };

  const loadMoreGames = () => {
    if (list?.hasMore) void loadGames(activeTab, list.page + 1);
  };

  const handleUpdate = async () => {
    if (!Object.values(accounts).some(name => name?.trim())) {
      Alert.alert('Add your account', 'Enter your username in Game Review first.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Open', onPress: () => navigation.navigate('GameReviewDashboard') },
      ]);
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    try {
      const added = await runInBackground('Updating games', () => updateMyGames(accounts, controller.signal));
      setUpdated(added > 0 ? `${added} new` : 'Up to date');
    } catch (error) {
      if (!controller.signal.aborted) {
        Alert.alert('Could not update', error instanceof Error ? error.message : String(error));
      }
    }
  };

  const handleImport = () => {
    navigation.navigate('ImportPGN', { target: activeTab });
  };


  const handleGamePress = (game: UserGame | MasterGame) => {
    // Navigate to Analysis Board with this game loaded
    navigation.navigate('Analysis', { game });
  };

  const handleDelete = async (gameId: string) => {
    if (Platform.OS === 'web') {
      const confirmed = window.confirm('Are you sure you want to delete this game?');
      if (confirmed) {
        if (activeTab === 'my-games') {
          await deleteUserGame(gameId);
        } else {
          await deleteMasterGame(gameId);
        }
        await refreshGames();
      }
    } else {
      Alert.alert(
        'Delete Game',
        'Are you sure you want to delete this game?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              if (activeTab === 'my-games') {
                await deleteUserGame(gameId);
              } else {
                await deleteMasterGame(gameId);
              }
              await refreshGames();
            },
          },
        ]
      );
    }
  };

  const handleDeleteAll = async () => {
    const gameType = activeTab === 'my-games' ? 'user games' : 'master games';
    const count = totalCount;

    if (Platform.OS === 'web') {
      const confirmed = window.confirm(`Are you sure you want to delete all ${count} ${gameType}? This cannot be undone.`);
      if (confirmed) {
        if (activeTab === 'my-games') {
          await deleteAllUserGames();
        } else {
          await deleteAllMasterGames();
        }
        await refreshGames();
      }
    } else {
      Alert.alert(
        'Delete All Games',
        `Are you sure you want to delete all ${count} ${gameType}? This cannot be undone.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete All',
            style: 'destructive',
            onPress: async () => {
              if (activeTab === 'my-games') {
                await deleteAllUserGames();
              } else {
                await deleteAllMasterGames();
              }
              await refreshGames();
            },
          },
        ]
      );
    }
  };

  const renderRightActions = (gameId: string) => {
    return (
      <TouchableOpacity
        style={styles.deleteButton}
        onPress={() => handleDelete(gameId)}
      >
        <Text style={styles.deleteButtonText}>Delete</Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {/* Tabs */}
      <View style={styles.tabs}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'my-games' && styles.tabActive]}
          onPress={() => setActiveTab('my-games')}
        >
          <Text style={[styles.tabText, activeTab === 'my-games' && styles.tabTextActive]}>
            My Games
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'master-games' && styles.tabActive]}
          onPress={() => setActiveTab('master-games')}
        >
          <Text style={[styles.tabText, activeTab === 'master-games' && styles.tabTextActive]}>
            Master Games
          </Text>
        </TouchableOpacity>
      </View>

      {/* Header with import and delete all buttons */}
      <View style={styles.header}>
        <Text style={styles.count}>{totalCount} game{totalCount !== 1 ? 's' : ''}{activeTab === 'my-games' && updated && ` · ${updated}`}</Text>
        <View style={styles.headerButtons}>
          {games.length > 0 && (
            <TouchableOpacity style={styles.deleteAllButton} onPress={handleDeleteAll}>
              <Text style={styles.deleteAllButtonText}>Delete All</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.updateButton} onPress={handleImport}>
            <Text style={styles.updateButtonText}>+ Import</Text>
          </TouchableOpacity>
          {activeTab === 'my-games' && (
            <TouchableOpacity style={styles.importButton} onPress={handleUpdate} disabled={updating}>
              {updating
                ? <ActivityIndicator size="small" color={colors.onAccent} />
                : <Text style={styles.importButtonText}>Update</Text>}
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Game list */}
      {!list ? null : games.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>No Games Yet</Text>
          <TouchableOpacity style={styles.emptyButton} onPress={handleImport}>
            <Text style={styles.emptyButtonText}>Import Games</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={games}
          keyExtractor={(item) => item.id}
          onEndReached={loadMoreGames}
          onEndReachedThreshold={0.5}
          refreshing={isRefreshing}
          onRefresh={refreshGames}
          ListFooterComponent={
            list.hasMore ? (
              <View style={styles.loadingFooter}>
                <ActivityIndicator size="small" color={colors.accentText} />
                <Text style={styles.loadingFooterText}>Loading more games...</Text>
              </View>
            ) : null
          }
          renderItem={({ item }) => (
            <Swipeable
              renderRightActions={() => renderRightActions(item.id)}
              overshootRight={false}
            >
              <TouchableOpacity
                style={styles.gameCard}
                onPress={() => handleGamePress(item)}
                activeOpacity={0.7}
              >
                <View style={styles.players}>
                  <Text style={styles.playerName}>{item.white}</Text>
                  <Text style={styles.vs}>vs</Text>
                  <Text style={styles.playerName}>{item.black}</Text>
                </View>
                <View style={styles.gameInfo}>
                  <Text style={styles.result}>{item.result}</Text>
                  <Text style={styles.separator}>•</Text>
                  <Text style={styles.date}>{item.date}</Text>
                  {item.eco && (
                    <>
                      <Text style={styles.separator}>•</Text>
                      <Text style={styles.eco}>{item.eco}</Text>
                    </>
                  )}
                </View>
                {item.event && <Text style={styles.event}>{item.event}</Text>}
              </TouchableOpacity>
            </Swipeable>
          )}
          contentContainerStyle={styles.listContent}
        />
      )}
    </View>
  );
}

const useStyles = createStyles(colors => ({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  tabs: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: {
    borderBottomColor: colors.accent,
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  tabTextActive: {
    color: colors.accentText,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  count: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  headerButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  deleteAllButton: {
    backgroundColor: colors.danger,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  deleteAllButtonText: {
    color: colors.onFill,
    fontSize: 11,
    fontWeight: '600',
  },
  updateButton: {
    backgroundColor: colors.control,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  updateButtonText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '600',
  },
  importButton: {
    backgroundColor: colors.accent,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  importButtonText: {
    color: colors.onAccent,
    fontSize: 11,
    fontWeight: '600',
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 6,
  },
  emptyButton: {
    backgroundColor: colors.accent,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
  },
  emptyButtonText: {
    color: colors.onAccent,
    fontSize: 13,
    fontWeight: '600',
  },
  listContent: {
    padding: 10,
  },
  gameCard: {
    backgroundColor: colors.surfaceRaised,
    borderRadius: 12,
    padding: 10,
    marginBottom: 8,
  },
  players: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  playerName: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  vs: {
    fontSize: 11,
    color: colors.textMuted,
    marginHorizontal: 6,
  },
  gameInfo: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  result: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.successText,
  },
  separator: {
    fontSize: 11,
    color: colors.textMuted,
    marginHorizontal: 6,
  },
  date: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  eco: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  event: {
    fontSize: 10,
    color: colors.textMuted,
    marginTop: 2,
  },
  deleteButton: {
    backgroundColor: colors.dangerTint,
    justifyContent: 'center',
    alignItems: 'center',
    width: 64,
    marginBottom: 8,
    borderRadius: 12,
  },
  deleteButtonText: {
    color: colors.dangerText,
    fontSize: 11,
    fontWeight: '600',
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

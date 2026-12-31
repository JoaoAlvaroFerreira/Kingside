/**
 * GameReviewScreen - Active game review session with board, tabs, and analysis
 */

import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  FlatList,
  useWindowDimensions,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore } from '@store';
import { ChessWorkspace } from '@components/chess/ChessWorkspace/ChessWorkspace';
import { useCompactLandscape } from '@hooks/useCompactLandscape';
import { EvalGraph } from '@components/chess/EvalGraph';
import { DatabaseService } from '@services/database/DatabaseService';
import { UserGame, MasterGame, MoveAnalysis } from '@types';
import { bookMovesLabel } from '@components/gameReview/RecentGamesPanel';
import { KeyMoveMarker } from '@components/chess/EvalBar/EvalBar';
import { createStyles, useColors } from '@/theme';

type ReviewTab = 'keyMoves' | 'graph' | 'yourGames' | 'masterGames';

interface GameReviewScreenProps {
  navigation: any;
  route: {
    params: {
      gameId: string;
    };
  };
}

export default function GameReviewScreen({ navigation, route: _route }: GameReviewScreenProps) {
  const styles = useStyles();
  const colors = useColors();
  const currentReviewSession = useStore(s => s.currentReviewSession);
  const advanceReviewMove = useStore(s => s.advanceReviewMove);
  const completeGameReview = useStore(s => s.completeGameReview);
  const { width } = useWindowDimensions();
  const compact = useCompactLandscape();
  const [completing, setCompleting] = useState(false);
  const [activeTab, setActiveTab] = useState<ReviewTab>('keyMoves');

  // FEN search state
  const [fenUserGames, setFenUserGames] = useState<UserGame[]>([]);
  const [fenMasterGames, setFenMasterGames] = useState<MasterGame[]>([]);
  const [loadingUserGames, setLoadingUserGames] = useState(false);
  const [loadingMasterGames, setLoadingMasterGames] = useState(false);
  const [lastSearchedFenUser, setLastSearchedFenUser] = useState<string | null>(null);
  const [lastSearchedFenMaster, setLastSearchedFenMaster] = useState<string | null>(null);

  useEffect(() => {
    if (!currentReviewSession) {
      navigation.goBack();
    }
  }, [currentReviewSession, navigation]);

  const currentMove = currentReviewSession?.moves[currentReviewSession.currentMoveIndex];
  const currentFen = currentMove?.fen;

  // Load user games when tab becomes active or FEN changes
  const loadUserGames = useCallback(async (fen: string) => {
    if (lastSearchedFenUser === fen) return;
    setLoadingUserGames(true);
    try {
      const { games } = await DatabaseService.searchUserGamesByFEN(fen);
      setFenUserGames(games);
      setLastSearchedFenUser(fen);
    } catch {
      setFenUserGames([]);
    } finally {
      setLoadingUserGames(false);
    }
  }, [lastSearchedFenUser]);

  const loadMasterGames = useCallback(async (fen: string) => {
    if (lastSearchedFenMaster === fen) return;
    setLoadingMasterGames(true);
    try {
      const { games } = await DatabaseService.searchMasterGamesByFEN(fen);
      setFenMasterGames(games);
      setLastSearchedFenMaster(fen);
    } catch {
      setFenMasterGames([]);
    } finally {
      setLoadingMasterGames(false);
    }
  }, [lastSearchedFenMaster]);

  // Trigger search when tab becomes active or position changes
  useEffect(() => {
    if (!currentFen) return;
    if (activeTab === 'yourGames') {
      loadUserGames(currentFen);
    } else if (activeTab === 'masterGames') {
      loadMasterGames(currentFen);
    }
  }, [activeTab, currentFen, loadUserGames, loadMasterGames]);

  // Reset last searched FENs when move changes so next tab activation re-fetches
  useEffect(() => {
    setLastSearchedFenUser(null);
    setLastSearchedFenMaster(null);
  }, [currentReviewSession?.currentMoveIndex]);

  if (!currentReviewSession || !currentMove) {
    return (
      <View style={styles.loadingContainer}>
        {currentReviewSession ? (
          <>
            <Text style={styles.errorText}>No moves found in this game</Text>
            <TouchableOpacity
              style={styles.backButtonError}
              onPress={() => navigation.goBack()}
            >
              <Text style={[styles.backButtonText, styles.backButtonErrorText]}>← Go Back</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <ActivityIndicator size="large" color={colors.accentText} />
            <Text style={styles.loadingText}>Loading review...</Text>
          </>
        )}
      </View>
    );
  }

  const isFirstMove = currentReviewSession.currentMoveIndex === 0;
  const isLastMove = currentReviewSession.currentMoveIndex === currentReviewSession.moves.length - 1;

  const handleComplete = async () => {
    setCompleting(true);
    try {
      await completeGameReview();
      navigation.goBack();
    } catch (error) {
      console.error('Failed to complete review:', error);
    } finally {
      setCompleting(false);
    }
  };

  const getKeyMoveColor = (reason?: string): string => {
    switch (reason) {
      case 'blunder':
        return colors.dangerText;
      case 'mistake':
        return colors.warningText;
      case 'inaccuracy':
        return colors.warningText;
      case 'repertoire-deviation':
      case 'opponent-novelty':
        return colors.deviationText;
      case 'transposition':
        return colors.successText;
      case 'brilliant':
        return colors.successText;
      default:
        return colors.text;
    }
  };

  const handleMoveSelect = (moveIndex: number) => {
    useStore.setState({
      currentReviewSession: {
        ...currentReviewSession,
        currentMoveIndex: moveIndex,
      },
    });
  };

  const keyMoves = currentReviewSession.moves.filter(m => m.isKeyMove);
  const bookMoves = currentReviewSession.moves.filter(
    m => m.repertoireMatch?.isUserMove && m.repertoireMatch.matched
  ).length;

  const isWideScreen = width > 900;
  const movesBesideBoard = compact.isCompact || isWideScreen;
  const graphWidth = isWideScreen ? Math.min(width * 0.5, 500) : width - 16;

  const renderKeyMoveItem = ({ item }: { item: MoveAnalysis }) => {
    const color = getKeyMoveColor(item.keyMoveReason);
    const moveNum = Math.floor(item.moveIndex / 2) + 1;
    const isWhite = item.moveIndex % 2 === 0;
    const isCurrent = item.moveIndex === currentReviewSession.currentMoveIndex;
    return (
      <TouchableOpacity
        style={[styles.keyMoveListItem, isCurrent && styles.keyMoveListItemActive]}
        onPress={() => handleMoveSelect(item.moveIndex)}
      >
        <Text style={[styles.keyMoveListNum, { color }]}>
          {moveNum}{isWhite ? '.' : '...'}
        </Text>
        <Text style={[styles.keyMoveListSan, { color }]}>{item.san}</Text>
        <View style={[styles.keyMoveReasonBadge, { backgroundColor: color }]}>
          <Text style={styles.keyMoveReasonText}>
            {item.keyMoveReason?.replace('-', ' ')}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderGameItem = ({ item }: { item: UserGame | MasterGame }) => (
    <View style={styles.gameListItem}>
      <Text style={styles.gameListPlayers}>{item.white} vs {item.black}</Text>
      <View style={styles.gameListDetails}>
        <Text style={styles.gameListResult}>{item.result}</Text>
        <Text style={styles.gameListDate}>{item.date}</Text>
      </View>
    </View>
  );

  const movePanel = (
    <View style={styles.moveHistoryBeside}>
      <Text style={styles.panelTitle}>Moves</Text>
      <ScrollView
        showsVerticalScrollIndicator={true}
        nestedScrollEnabled
      >
        {currentReviewSession.moves.map((move, index) => {
          const isCurrent = index === currentReviewSession.currentMoveIndex;
          const moveColor = move.isKeyMove ? getKeyMoveColor(move.keyMoveReason) : '#fff';

          return (
            <TouchableOpacity
              key={index}
              style={[
                styles.moveItem,
                isCurrent && styles.moveItemCurrent,
                move.isKeyMove && styles.moveItemKey,
              ]}
              onPress={() => handleMoveSelect(index)}
            >
              <Text style={[styles.moveNumber, { color: moveColor }]}>
                {Math.floor(index / 2) + 1}{index % 2 === 0 ? '.' : '...'}
              </Text>
              <Text style={[styles.moveSan, { color: moveColor }]}>{move.san}</Text>
              {move.isKeyMove && (
                <View style={[styles.keyMoveBadge, { backgroundColor: moveColor }]}>
                  <Text style={styles.keyMoveBadgeText}>!</Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Text style={styles.backButtonText}>← Back</Text>
        </TouchableOpacity>
        <View style={styles.headerInfo}>
          <Text style={styles.headerText}>
            Move {currentReviewSession.currentMoveIndex + 1} / {currentReviewSession.moves.length}
          </Text>
          {bookMoves > 0 && <Text style={styles.headerPraise}>{bookMovesLabel(bookMoves)}!</Text>}
          {currentReviewSession.keyMoveIndices.length > 0 && (
            <Text style={styles.headerSubtext}>
              {currentReviewSession.keyMoveIndices.length} key moves
            </Text>
          )}
        </View>
        <TouchableOpacity
          onPress={handleComplete}
          style={styles.completeButton}
          disabled={completing}
        >
          {completing ? (
            <ActivityIndicator size="small" color={colors.text} />
          ) : (
            <Text style={styles.completeButtonText}>Complete</Text>
          )}
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scrollContainer}
        contentContainerStyle={styles.scrollContent}
        onLayout={compact.onLayout}
      >
        {/* Main Content */}
        <View style={styles.mainContent}>
          {/* Board with evaluation via ChessWorkspace */}
          <View style={!movesBesideBoard && styles.boardSection}>
            <ChessWorkspace
              fen={currentMove.fen}
              disabled={true}
              screenKey="gameReview"
              currentEval={currentMove.evalBefore ?? null}
              moveEvals={currentReviewSession.moves.map(m => ({ evaluation: m.evalAfter }))}
              keyMoves={currentReviewSession.moves
                .filter(m => m.isKeyMove && m.keyMoveReason)
                .map(m => ({
                  index: m.moveIndex,
                  reason: m.keyMoveReason!,
                  evaluation: m.evalAfter?.score,
                } as KeyMoveMarker))}
              currentMoveIndexOverride={currentReviewSession.currentMoveIndex}
              orientationOverride={currentReviewSession.userColor}
              maxBoardSize={compact.isCompact ? compact.maxBoardSize : undefined}
              sidePanel={movesBesideBoard ? movePanel : undefined}
            />
          </View>
        </View>

        {/* Navigation Controls */}
        <View style={styles.navigationPanel}>
          <View style={styles.navRow}>
            <TouchableOpacity
              style={[styles.navButton, isFirstMove && styles.navButtonDisabled]}
              onPress={() => advanceReviewMove('prev')}
              disabled={isFirstMove}
            >
              <Text style={styles.navButtonText}>← Prev</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.navButton}
              onPress={() => advanceReviewMove('prevKey')}
            >
              <Text style={styles.navButtonText}>← Key</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.navButton}
              onPress={() => advanceReviewMove('nextKey')}
            >
              <Text style={styles.navButtonText}>Key →</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.navButton, isLastMove && styles.navButtonDisabled]}
              onPress={() => advanceReviewMove('next')}
              disabled={isLastMove}
            >
              <Text style={styles.navButtonText}>Next →</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Tab Bar */}
        <View style={styles.tabBar}>
          {(['keyMoves', 'graph', 'yourGames', 'masterGames'] as ReviewTab[]).map(tab => (
            <TouchableOpacity
              key={tab}
              style={[styles.tabButton, activeTab === tab && styles.tabButtonActive]}
              onPress={() => setActiveTab(tab)}
            >
              <Text style={[styles.tabButtonText, activeTab === tab && styles.tabButtonTextActive]}>
                {tab === 'keyMoves' ? 'Key Moves' :
                 tab === 'graph' ? 'Graph' :
                 tab === 'yourGames' ? 'Your Games' : 'Master Games'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Tab Content */}
        <View style={styles.tabContent}>
          {/* Tab 1: Key Moves */}
          {activeTab === 'keyMoves' && (
            <View>
              {/* Current key move info */}
              {currentMove.isKeyMove && (
                <View style={styles.keyMovePanel}>
                  <Text style={styles.keyMoveTitle}>
                    Key Move: {currentMove.keyMoveReason?.toUpperCase()}
                  </Text>
                  {currentMove.evalDelta !== undefined && (
                    <Text style={styles.keyMoveDetail}>
                      Evaluation change: {(currentMove.evalDelta / 100).toFixed(2)} pawns
                    </Text>
                  )}
                  {currentMove.repertoireMatch && !currentMove.repertoireMatch.matched && (
                    <View style={styles.deviationInfo}>
                      <Text style={styles.deviationTitle}>Repertoire Deviation</Text>
                      <Text style={styles.deviationText}>
                        Type: {currentMove.repertoireMatch.deviationType}
                      </Text>
                      {currentMove.repertoireMatch.expectedMoves && currentMove.repertoireMatch.expectedMoves.length > 0 && (
                        <Text style={styles.deviationText}>
                          Expected: {currentMove.repertoireMatch.expectedMoves.join(', ')}
                        </Text>
                      )}
                    </View>
                  )}
                  {currentMove.evalBefore?.bestMoveSan && currentMove.evalBefore.bestMoveSan !== currentMove.san && (
                    <Text style={styles.keyMoveDetail}>
                      Best move: {currentMove.evalBefore.bestMoveSan}
                    </Text>
                  )}
                </View>
              )}

              {/* All key moves list */}
              {keyMoves.length > 0 ? (
                <FlatList
                  data={keyMoves}
                  keyExtractor={item => item.moveIndex.toString()}
                  renderItem={renderKeyMoveItem}
                  scrollEnabled={false}
                />
              ) : (
                <Text style={styles.emptyTabText}>No key moves in this game</Text>
              )}
            </View>
          )}

          {/* Tab 2: Eval Graph */}
          {activeTab === 'graph' && (
            <View style={styles.graphContainer}>
              <EvalGraph
                evaluations={currentReviewSession.moves.map(m => m.evalAfter ?? null)}
                currentMoveIndex={currentReviewSession.currentMoveIndex}
                onMoveSelect={handleMoveSelect}
                width={graphWidth}
                height={100}
              />
            </View>
          )}

          {/* Tab 3: Your Games */}
          {activeTab === 'yourGames' && (
            <View>
              {loadingUserGames ? (
                <View style={styles.tabLoading}>
                  <ActivityIndicator size="small" color={colors.accentText} />
                  <Text style={styles.tabLoadingText}>Searching games...</Text>
                </View>
              ) : fenUserGames.length > 0 ? (
                <FlatList
                  data={fenUserGames}
                  keyExtractor={item => item.id}
                  renderItem={renderGameItem}
                  scrollEnabled={false}
                />
              ) : (
                <Text style={styles.emptyTabText}>No games found at this position</Text>
              )}
            </View>
          )}

          {/* Tab 4: Master Games */}
          {activeTab === 'masterGames' && (
            <View>
              {loadingMasterGames ? (
                <View style={styles.tabLoading}>
                  <ActivityIndicator size="small" color={colors.accentText} />
                  <Text style={styles.tabLoadingText}>Searching games...</Text>
                </View>
              ) : fenMasterGames.length > 0 ? (
                <FlatList
                  data={fenMasterGames}
                  keyExtractor={item => item.id}
                  renderItem={renderGameItem}
                  scrollEnabled={false}
                />
              ) : (
                <Text style={styles.emptyTabText}>No games found at this position</Text>
              )}
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = createStyles(colors => ({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: colors.text,
    fontSize: 13,
    marginTop: 8,
  },
  errorText: {
    color: colors.dangerText,
    fontSize: 13,
    marginBottom: 12,
    textAlign: 'center',
  },
  backButtonErrorText: { color: colors.onAccent },
  backButtonError: {
    backgroundColor: colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backButton: {
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  backButtonText: {
    color: colors.accentText,
    fontSize: 11,
    fontWeight: '600',
  },
  headerInfo: {
    flex: 1,
    alignItems: 'center',
  },
  headerText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '600',
  },
  headerPraise: { fontSize: 12, fontWeight: '600', color: colors.successText },
  headerSubtext: {
    color: colors.textSecondary,
    fontSize: 9,
    marginTop: 1,
  },
  completeButton: {
    backgroundColor: colors.success,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    minWidth: 64,
    alignItems: 'center',
  },
  completeButtonText: {
    color: colors.onFill,
    fontSize: 10,
    fontWeight: '600',
  },
  scrollContainer: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 12,
  },
  mainContent: {
    paddingTop: 8,
    maxWidth: '100%',
  },
  boardSection: {
    alignItems: 'center',
  },
  panelTitle: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 4,
  },
  moveHistoryBeside: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 8,
  },
  moveItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 2,
    paddingHorizontal: 4,
    borderRadius: 2,
    marginBottom: 1,
    gap: 4,
  },
  moveItemCurrent: {
    backgroundColor: colors.accentTint,
  },
  moveItemKey: {
    borderLeftWidth: 3,
    borderLeftColor: colors.warningText,
  },
  moveNumber: {
    fontSize: 9,
    fontWeight: '600',
    width: 24,
  },
  moveSan: {
    fontSize: 9,
    fontWeight: '500',
    flex: 1,
  },
  keyMoveBadge: {
    width: 12,
    height: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyMoveBadgeText: {
    color: colors.background,
    fontSize: 8,
    fontWeight: '700',
  },
  navigationPanel: {
    marginHorizontal: 8,
    marginTop: 8,
  },
  navRow: {
    flexDirection: 'row',
    gap: 4,
  },
  navButton: {
    flex: 1,
    backgroundColor: colors.surface,
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  navButtonDisabled: {
    opacity: 0.3,
  },
  navButtonText: {
    color: colors.text,
    fontSize: 10,
    fontWeight: '600',
  },
  // Tab bar
  tabBar: {
    flexDirection: 'row',
    marginHorizontal: 8,
    marginTop: 8,
    backgroundColor: colors.surface,
    borderRadius: 8,
    overflow: 'hidden',
  },
  tabButton: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabButtonActive: {
    borderBottomColor: colors.accent,
    backgroundColor: colors.surfaceRaised,
  },
  tabButtonText: {
    color: colors.textSecondary,
    fontSize: 9,
    fontWeight: '600',
  },
  tabButtonTextActive: {
    color: colors.accentText,
  },
  tabContent: {
    marginHorizontal: 8,
    marginTop: 4,
    minHeight: 100,
  },
  // Key moves tab
  keyMovePanel: {
    padding: 8,
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderLeftWidth: 3,
    borderLeftColor: colors.warningText,
    marginBottom: 8,
  },
  keyMoveTitle: {
    color: colors.warningText,
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 4,
  },
  keyMoveDetail: {
    color: colors.text,
    fontSize: 10,
    marginBottom: 2,
  },
  deviationInfo: {
    marginTop: 4,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  deviationTitle: {
    color: colors.deviationText,
    fontSize: 10,
    fontWeight: '600',
    marginBottom: 2,
  },
  deviationText: {
    color: colors.textSecondary,
    fontSize: 10,
    marginBottom: 1,
  },
  keyMoveListItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 6,
    backgroundColor: colors.surface,
    borderRadius: 6,
    marginBottom: 2,
    gap: 6,
  },
  keyMoveListItemActive: {
    backgroundColor: colors.accentTint,
  },
  keyMoveListNum: {
    fontSize: 10,
    fontWeight: '600',
    width: 28,
  },
  keyMoveListSan: {
    fontSize: 10,
    fontWeight: '600',
    width: 36,
  },
  keyMoveReasonBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  keyMoveReasonText: {
    color: colors.background,
    fontSize: 8,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  // Graph tab
  graphContainer: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  // Game list tabs
  tabLoading: {
    alignItems: 'center',
    padding: 12,
  },
  tabLoadingText: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 8,
  },
  emptyTabText: {
    color: colors.textSecondary,
    fontSize: 11,
    textAlign: 'center',
    paddingVertical: 12,
  },
  gameListItem: {
    padding: 6,
    backgroundColor: colors.surface,
    borderRadius: 6,
    marginBottom: 2,
  },
  gameListPlayers: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 2,
  },
  gameListDetails: {
    flexDirection: 'row',
    gap: 8,
  },
  gameListResult: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '600',
  },
  gameListDate: {
    color: colors.textSecondary,
    fontSize: 10,
  },
}));

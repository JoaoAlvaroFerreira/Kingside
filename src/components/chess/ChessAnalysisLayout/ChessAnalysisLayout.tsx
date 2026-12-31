/**
 * ChessAnalysisLayout - Shared layout for analysis-style screens
 *
 * Landscape: board filling the height, tabbed section beside it
 * Portrait:  board above the tabbed section (Moves | Your Games | Master | Find Position)
 *
 * Used by: AnalysisBoardScreen, RepertoireStudyScreen
 */

import React, { useState, useMemo, useEffect } from 'react';
import { View, Text, TouchableOpacity, useWindowDimensions, ActivityIndicator } from 'react-native';
import { ChessWorkspace } from '@components/chess/ChessWorkspace/ChessWorkspace';
import { MoveHistory } from '@components/chess/MoveHistory/MoveHistory';
import { MoveNavBar } from '@components/chess/MoveHistory/MoveNavBar';
import { SettingsModal } from '@components/chess/ChessWorkspace/SettingsModal';
import { GameList, formatCount } from '@components/repertoire/GameList';

/**
 * The number on a tab is how many games reached the position, not how many the book kept
 * a handle on. The two differ by orders of magnitude at shallow positions, and the count
 * a player wants there is "how often have they been here", not "how many can I open".
 */
function tabCount(shown: number, hasMore?: boolean, total?: number): string {
  if (total && total > shown) return total.toLocaleString();
  return formatCount(shown, hasMore);
}
import { StackActions, useNavigation } from '@react-navigation/native';
import { RepertoireMatchList } from '@components/repertoire/RepertoireMatchList';
import { useEntitlement } from '@hooks/useEntitlement';
import { ProLabel } from '@components/tiers/ProLock';
import { canFindPosition, FREE_FIND_POSITION_PLIES } from '@services/tiers/tiers';
import { MoveTree } from '@utils/MoveTree';
import { ChapterFenMatch } from '@utils/extractRepertoirePositions';
import { DatabaseService } from '@services/database/DatabaseService';
import { UserGame, MasterGame, ScreenKey, HeroColor, normalizeFen } from '@types';
import { useStore } from '@store';
import { CandidateSource } from '@hooks/useCandidateMoves';
import { useInactiveRepertoireIds } from '@hooks/useInactiveRepertoireIds';
import { useCompactLandscape } from '@hooks/useCompactLandscape';
import { createStyles, useColors } from '@/theme';

const EMPTY_MATCHES: ChapterFenMatch[] = [];

/** The tab bar, a few moves and the arrows. Everything else gives way before these do. */
const MIN_TABS_HEIGHT = 180;

type AnalysisTab = 'moves' | 'yourGames' | 'masterGames' | 'opponent' | 'findPosition';

interface ChessAnalysisLayoutProps {
  // MoveTree state (owned by parent screen)
  moveTree: MoveTree;
  currentFen: string;
  currentNodeId: string | null;
  onMove: (from: string, to: string) => void;
  onNavigate: (nodeId: string | null) => void;
  onGoBack: () => void;
  onGoForward: () => void;
  onGoToStart: () => void;
  onGoToEnd: () => void;
  onPromoteToMainLine?: (nodeId: string) => void;
  onDeleteMove?: (nodeId: string) => void;

  // Screen config
  screenKey: ScreenKey;
  orientationOverride?: 'white' | 'black';

  // Game search results (from useGameSearch hook)
  userGames: UserGame[];
  userHasMore?: boolean;
  masterGames: MasterGame[];
  /** Book samples are capped, so the master count may understate what exists. */
  masterHasMore?: boolean;
  /** Set only when preparing against someone: their games, and the name for the tab. */
  opponentGames?: MasterGame[];
  opponentHasMore?: boolean;
  opponentTotal?: number;
  masterTotal?: number;
  opponentName?: string;
  opponentBookId?: string;
  /** The colour they are being prepared against with, i.e. the colour they had. */
  opponentColor?: HeroColor;
  loadingGames: boolean;
  onSelectGame: (game: UserGame | MasterGame) => void;
  onSelectRepertoireMatch: (match: ChapterFenMatch) => void;
  /**
   * Bumped by the screen to ask for the Moves tab. A counter rather than a boolean so
   * repeated requests each register — loading a second game from the same list has to
   * switch back again.
   */
  showMovesSignal?: number;
  /** Hand the current position to the training dashboard. Omit to hide the action. */
  onDrillFromPosition?: () => void;
  /** Save the line through a move as one of the user's games. Omit to hide the action. */
  onAddToMyGames?: (nodeId: string) => void;

  // Optional content injected into the wide layout (e.g. left panel for repertoire)
  wideLeftPanel?: React.ReactNode;
  // Optional content above the board in narrow mode (e.g. chapter selector)
  narrowHeader?: React.ReactNode;
}

export function ChessAnalysisLayout({
  moveTree,
  currentFen,
  currentNodeId,
  onMove,
  onNavigate,
  onGoBack,
  onGoForward,
  onGoToStart,
  onGoToEnd,
  onPromoteToMainLine,
  onDeleteMove,
  screenKey,
  orientationOverride,
  userGames,
  userHasMore,
  masterGames,
  masterHasMore,
  opponentGames,
  opponentHasMore,
  opponentTotal,
  masterTotal,
  opponentName,
  opponentBookId,
  opponentColor,
  loadingGames,
  onSelectGame,
  onSelectRepertoireMatch,
  showMovesSignal,
  onDrillFromPosition,
  onAddToMyGames,
  wideLeftPanel,
  narrowHeader,
}: ChessAnalysisLayoutProps) {
  const styles = useStyles();
  const colors = useColors();
  const navigation = useNavigation();
  const { width, height } = useWindowDimensions();
  const screenSettings = useStore(s => s.screenSettings);
  const repertoires = useStore(s => s.repertoires);
  const compact = useCompactLandscape();
  const isSideBySide = compact.isCompact || (width > 700 && width > height);
  const { visibleTabs, moveHistoryVisible } = screenSettings[screenKey];

  const [activeTab, setActiveTab] = useState<AnalysisTab>('moves');
  const { tier, showPaywall } = useEntitlement();
  const findPositionLocked = !canFindPosition(tier, currentFen);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(0);

  useEffect(() => {
    if (showMovesSignal && moveHistoryVisible) setActiveTab('moves');
  }, [showMovesSignal]); // eslint-disable-line react-hooks/exhaustive-deps

  // Find Position resolves through the SQLite FEN index — one indexed lookup for the
  // current position. Building an in-memory index of every position in every chapter
  // here (the previous approach) cost O(all repertoire nodes) on every mount, which is
  // unusable once the repertoire set gets large.
  const inactiveRepertoireIds = useInactiveRepertoireIds();
  const [repertoireMatches, setRepertoireMatches] = useState<ChapterFenMatch[]>(EMPTY_MATCHES);
  useEffect(() => {
    if (!visibleTabs.findPosition || findPositionLocked) {
      setRepertoireMatches(EMPTY_MATCHES);
      return;
    }
    let cancelled = false;
    DatabaseService.findChaptersByFen(normalizeFen(currentFen), inactiveRepertoireIds).then(hits => {
      if (cancelled) return;
      const matches: ChapterFenMatch[] = [];
      for (const hit of hits) {
        const repertoire = repertoires.find(r => r.id === hit.repertoireId);
        const chapter = repertoire?.chapters.find(c => c.id === hit.chapterId);
        if (!repertoire || !chapter) continue;
        matches.push({
          repertoireId: repertoire.id,
          repertoireName: repertoire.name,
          chapterId: chapter.id,
          chapterName: chapter.name,
        });
      }
      setRepertoireMatches(matches);
    });
    return () => { cancelled = true; };
  }, [currentFen, repertoires, inactiveRepertoireIds, visibleTabs.findPosition, findPositionLocked]);
  const lockedFindPosition = (
    <View style={styles.locked}>
      <Text style={styles.lockedText}>
        Free looks up the first {FREE_FIND_POSITION_PLIES / 2} moves of each side.
      </Text>
      <TouchableOpacity style={styles.proButton} onPress={() => showPaywall('findPosition')}>
        <Text style={styles.proButtonText}>See Pro</Text>
      </TouchableOpacity>
    </View>
  );

  // Flat moves for standalone MoveHistory (narrow/tabbed mode)
  const structureVersion = moveTree.structureVersion;
  const flatMoves = useMemo(
    () => moveTree.getFlatMoves(),
    [moveTree, structureVersion] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const canGoBack = !moveTree.isAtStart();
  const canGoForward = !moveTree.isAtEnd();

  const playFrom = (nodeId: string | null) => {
    onNavigate(nodeId);
    navigation.dispatch(StackActions.push('PlayFrom', {
      moves: moveTree.getCurrentPath().map(node => node.san),
      startFen: moveTree.getStartFen(),
      // Read when pressed: MoveHistory keeps old handlers until the position changes
      playAs: orientationOverride ?? useStore.getState().screenSettings[screenKey].orientation,
    }));
  };

  const navProps = {
    onGoBack,
    onGoForward,
    onGoToStart,
    onGoToEnd,
    onSettingsPress: () => setSettingsVisible(true),
    canGoBack,
    canGoForward,
  };

  const TABS: { key: AnalysisTab; label: string; locked?: boolean }[] = [
    ...(moveHistoryVisible ? [{ key: 'moves' as const, label: 'Moves' }] : []),
    ...(visibleTabs.yourGames ? [{ key: 'yourGames' as const, label: `Your Games (${formatCount(userGames.length, userHasMore)})` }] : []),
    ...(visibleTabs.masterGames ? [{ key: 'masterGames' as const, label: `Master (${tabCount(masterGames.length, masterHasMore, masterTotal)})` }] : []),
    // Only present while preparing against someone, so it never competes for space
    // in ordinary analysis.
    ...(opponentName ? [{ key: 'opponent' as const, label: `${opponentName} (${tabCount((opponentGames ?? []).length, opponentHasMore, opponentTotal)})` }] : []),
    ...(visibleTabs.findPosition ? [{ key: 'findPosition' as const, label: findPositionLocked ? 'Find Position' : `Find Position (${repertoireMatches.length})`, locked: findPositionLocked }] : []),
  ];
  const effectiveActiveTab = TABS.some(t => t.key === activeTab) ? activeTab : TABS[0]?.key;

  // Arrows follow the tab, so the board shows one kind at a time instead of stacking
  // engine + repertoire + both game sources into a mess. The Moves tab keeps the engine
  // arrow it has always had.
  const candidateSource: CandidateSource =
    effectiveActiveTab === 'findPosition' ? (findPositionLocked ? 'none' : 'repertoire')
    : effectiveActiveTab === 'yourGames' ? 'user'
    : effectiveActiveTab === 'opponent' ? 'opponent'
    : effectiveActiveTab === 'masterGames' ? 'master'
    : 'none';

  const tabbedSection = (
    <>
      {/* Tab Bar */}
      {TABS.length > 0 && (
      <View style={styles.tabBar}>
        {TABS.map(tab => (
          <TouchableOpacity
            key={tab.key}
            style={[styles.tabButton, effectiveActiveTab === tab.key && styles.tabButtonActive]}
            onPress={() => setActiveTab(tab.key)}
          >
            <ProLabel
              feature="findPosition"
              locked={!!tab.locked}
              style={[
                styles.tabButtonText,
                effectiveActiveTab === tab.key && styles.tabButtonTextActive,
                tab.locked && styles.tabButtonTextLocked,
              ]}
            >
              {tab.label}
            </ProLabel>
          </TouchableOpacity>
        ))}
      </View>
      )}

      {/* Tab Content */}
      <View style={styles.tabContent}>
        {effectiveActiveTab === 'moves' && (
          <MoveHistory
            moves={flatMoves}
            currentNodeId={currentNodeId}
            onNavigate={onNavigate}
            onPromoteToMainLine={onPromoteToMainLine}
            onDeleteMove={onDeleteMove}
            onPlayFrom={playFrom}
            onAddToMyGames={onAddToMyGames}
            {...navProps}
          />
        )}

        {effectiveActiveTab === 'yourGames' && (
          <View style={styles.tabGameList}>
            {loadingGames ? (
              <View style={styles.tabLoading}>
                <ActivityIndicator size="small" color={colors.accentText} />
                <Text style={styles.tabLoadingText}>Searching games...</Text>
              </View>
            ) : (
              <GameList
                title="Your Games"
                games={userGames}
                hasMore={userHasMore}
                onSelect={onSelectGame}
                defaultCollapsed={false}
                loading={false}
              />
            )}
          </View>
        )}

        {effectiveActiveTab === 'opponent' && (
          <View style={styles.tabGameList}>
            {loadingGames ? (
              <View style={styles.tabLoading}>
                <ActivityIndicator size="small" color={colors.accentText} />
                <Text style={styles.tabLoadingText}>Searching games...</Text>
              </View>
            ) : (
              <>
              {opponentColor && normalizeFen(currentFen).split(' ')[1] !== opponentColor && (
                <Text style={styles.opponentHint}>
                  Your move — their replies show once you play one.
                </Text>
              )}
              <GameList
                title={opponentColor
                  ? `${opponentName} as ${opponentColor === 'w' ? 'White' : 'Black'} here`
                  : `${opponentName} here`}
                games={opponentGames ?? []}
                hasMore={opponentHasMore}
                total={opponentTotal}
                onSelect={onSelectGame}
                defaultCollapsed={false}
                loading={false}
              />
              </>
            )}
          </View>
        )}

        {effectiveActiveTab === 'masterGames' && (
          <View style={styles.tabGameList}>
            {loadingGames ? (
              <View style={styles.tabLoading}>
                <ActivityIndicator size="small" color={colors.accentText} />
                <Text style={styles.tabLoadingText}>Searching games...</Text>
              </View>
            ) : (
              <GameList
                title="Master Games"
                games={masterGames}
                hasMore={masterHasMore}
                total={masterTotal}
                onSelect={onSelectGame}
                defaultCollapsed={false}
                loading={false}
              />
            )}
          </View>
        )}

        {effectiveActiveTab === 'findPosition' && (
          <View style={styles.tabGameList}>
            <View style={styles.positionActions}>
              <TouchableOpacity style={styles.positionAction} onPress={() => playFrom(currentNodeId)}>
                <Text style={styles.positionActionText}>Play from here</Text>
              </TouchableOpacity>
              {onDrillFromPosition && repertoireMatches.length > 0 && (
                <TouchableOpacity style={styles.positionAction} onPress={onDrillFromPosition}>
                  <Text style={styles.positionActionText}>Drill from here</Text>
                </TouchableOpacity>
              )}
            </View>
            {findPositionLocked ? lockedFindPosition : (
              <RepertoireMatchList
                matches={repertoireMatches}
                onSelect={onSelectRepertoireMatch}
                defaultCollapsed={false}
              />
            )}
          </View>
        )}
      </View>

      {!moveHistoryVisible && (
        <View style={styles.navBar}>
          <MoveNavBar {...navProps} />
        </View>
      )}
    </>
  );

  const boardProps = {
    fen: currentFen,
    onMove,
    moveTree,
    currentNodeId,
    screenKey,
    orientationOverride,
    showSettingsGear: false,
    candidateSource,
    opponentBookId,
    opponentColor,
  };

  const settingsModal = (
    <SettingsModal
      visible={settingsVisible}
      onClose={() => setSettingsVisible(false)}
      screenKey={screenKey}
      currentSettings={screenSettings[screenKey]}
      onPlayFromPosition={() => playFrom(currentNodeId)}
    />
  );

  // ── Landscape: board left, tabs beside it ──
  if (isSideBySide) {
    return (
      // Keyed apart from the portrait layout: a view that has already been resized when it starts
      // being measured never reports its size
      <View key="landscape" style={styles.container}>
        <View style={styles.wideRow}>
          {wideLeftPanel}
          <View style={styles.wideMain} onLayout={compact.onLayout}>
            <ChessWorkspace
              {...boardProps}
              maxBoardSize={compact.maxBoardSize}
              sidePanel={<View style={styles.tabs}>{tabbedSection}</View>}
              sidePanelHeight={compact.layoutHeight}
            />
          </View>
        </View>
        {settingsModal}
      </View>
    );
  }

  // ── Narrow / portrait layout: tabbed ──
  return (
    <View key="portrait" style={styles.container} onLayout={compact.onLayout}>
      <View onLayout={e => setHeaderHeight(e.nativeEvent.layout.height)}>{narrowHeader}</View>

      <ChessWorkspace
        {...boardProps}
        maxHeight={compact.layoutHeight && compact.layoutHeight - headerHeight - MIN_TABS_HEIGHT}
      />

      <View style={styles.tabs}>{tabbedSection}</View>

      {settingsModal}
    </View>
  );
}

const useStyles = createStyles(colors => ({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  // ── Wide layout ──
  wideRow: {
    flex: 1,
    flexDirection: 'row',
  },
  wideMain: {
    flex: 1,
    flexDirection: 'column',
  },
  // ── Tabbed layout (below the board in portrait, beside it in landscape) ──
  tabs: {
    flexGrow: 1,
    flexShrink: 0,
    flexBasis: MIN_TABS_HEIGHT,
  },
  tabBar: {
    flexDirection: 'row',
    marginHorizontal: 8,
    marginTop: 4,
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
    fontSize: 11,
    fontWeight: '600',
  },
  tabButtonTextActive: {
    color: colors.accentText,
  },
  tabButtonTextLocked: {
    color: colors.textMuted,
  },
  tabContent: {
    flex: 1,
    marginHorizontal: 8,
    marginTop: 4,
    marginBottom: 4,
  },
  navBar: {
    marginHorizontal: 12,
    marginBottom: 8,
  },
  tabGameList: {
    flex: 1,
  },
  locked: { padding: 16, gap: 8 },
  lockedText: { color: colors.textMuted, fontSize: 13, textAlign: 'center' },
  positionActions: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  positionAction: {
    flex: 1,
    backgroundColor: colors.control,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  positionActionText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  proButton: {
    backgroundColor: colors.accent,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 10,
  },
  proButtonText: {
    color: colors.onAccent,
    fontSize: 15,
    fontWeight: '600',
  },
  tabLoading: {
    alignItems: 'center',
    padding: 12,
  },
  opponentHint: {
    color: colors.textMuted, fontSize: 12, paddingHorizontal: 4, paddingBottom: 8,
  },
  tabLoadingText: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 8,
  },
}));

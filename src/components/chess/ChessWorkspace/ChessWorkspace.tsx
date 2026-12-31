/**
 * ChessWorkspace - Unified chess board layout with settings
 * Composes: EvalBar, InteractiveChessBoard, EngineLines, Settings gear
 *
 * Wide mode:  [EvalBar | Board]  [EngineLines / comment / sidePanel]  (side-by-side)
 * Narrow mode: [EvalBar | Board] stacked above [EngineLines] above the comment
 */

import React, { useState, useMemo } from 'react';
import { View, Text, ScrollView, TouchableOpacity, useWindowDimensions } from 'react-native';
import { InteractiveChessBoard } from '@components/chess/InteractiveChessBoard/InteractiveChessBoard';
import type { PromotionPiece } from '@components/chess/InteractiveChessBoard/PromotionPicker';
import { BlindfoldBoard } from '@components/chess/BlindfoldBoard/BlindfoldBoard';
import { EvalBar, KeyMoveMarker } from '@components/chess/EvalBar/EvalBar';
import { EngineLines } from '@components/chess/EngineLines/EngineLines';
import { MoveTree } from '@utils/MoveTree';
import { NAG_SYMBOLS } from '@utils/nagSymbols';
import { EngineEvaluation, ScreenKey, HeroColor } from '@types';
import { SettingsModal } from './SettingsModal';
import { useStore } from '@store';
import { useEngine } from '@hooks/useEngine';
import { useCandidateMoves, CandidateSource } from '@hooks/useCandidateMoves';
import { Icon } from '@components/Icon';
import { createStyles, useColors } from '@/theme';

/** Below this board size the side column is too short for a full-height comment. */
const SHORT_BOARD = 400;
/** Kept free for a comment even when there is none, so the board does not resize between moves. */
const COMMENT_RESERVE = 48;
/** Padding above the board and the gap under it. */
const STACK_GAPS = 8;

interface ChessWorkspaceProps {
  // Board control
  fen: string;
  onMove?: (from: string, to: string, promotion?: PromotionPiece) => void;
  disabled?: boolean;

  // Move tree (optional)
  moveTree?: MoveTree | null;
  currentNodeId?: string | null;

  // Engine analysis — leave undefined to let ChessWorkspace run the engine internally.
  // Pass an explicit value (including null) to override with pre-computed data (e.g. GameReview).
  currentEval?: EngineEvaluation | null;
  moveEvals?: Array<{ evaluation?: EngineEvaluation | null }>;
  keyMoves?: KeyMoveMarker[];

  // Screen identification (for settings)
  screenKey: ScreenKey;

  // Feature toggles (override screen settings)
  showSettingsGear?: boolean;

  // Orientation override (e.g., from repertoire.color)
  orientationOverride?: 'white' | 'black';

  /** Hides the pieces, and with them everything that would give them away. */
  blindfold?: { peeking: boolean };

  // Hint arrow (UCI format e.g. "e2e4") — shown independently of engine state
  hintArrow?: string;
  hintArrowColor?: string;

  // Override move index for eval bar (e.g. game review without MoveTree)
  currentMoveIndexOverride?: number;

  // Extra vertical px already consumed by siblings (e.g. game lists below).
  // Subtracted from available height when computing board size.
  verticalOffset?: number;

  // Which source draws candidate-move arrows on the board. Driven by the active tab so
  // only one kind of arrow is ever on the board at once; 'none' leaves just the engine's.
  candidateSource?: CandidateSource;
  /** The opponent book the arrows read when candidateSource is 'opponent'. */
  opponentBookId?: string;
  /** The colour that opponent is being prepared against with; gates their arrows to
   *  the plies they actually move on. */
  opponentColor?: HeroColor;

  // Hard cap on board size (px). Used when ChessWorkspace is placed inside a
  // constrained container whose width is smaller than what useWindowDimensions reports.
  maxBoardSize?: number;

  /** Stacked layout only: height the board, engine lines and comment may take together. */
  maxHeight?: number;

  // Content for a column beside the board, under the engine lines. Forces the side-by-side
  // arrangement, with the board sized by maxBoardSize rather than half the window.
  sidePanel?: React.ReactNode;
  /** Height of that column. Defaults to the board's. */
  sidePanelHeight?: number;
}

export const ChessWorkspace: React.FC<ChessWorkspaceProps> = ({
  fen,
  onMove,
  disabled = false,
  moveTree,
  currentNodeId,
  candidateSource = 'none',
  opponentBookId,
  opponentColor,
  currentEval,
  moveEvals = [],
  keyMoves = [],
  screenKey,
  showSettingsGear = true,
  orientationOverride,
  blindfold,
  hintArrow,
  hintArrowColor,
  currentMoveIndexOverride,
  verticalOffset = 0,
  maxBoardSize,
  maxHeight,
  sidePanel,
  sidePanelHeight,
}) => {
  const styles = useStyles();
  const colors = useColors();
  const { width, height } = useWindowDimensions();
  const screenSettings = useStore(s => s.screenSettings);
  const settings = screenSettings[screenKey];

  const [settingsVisible, setSettingsVisible] = useState(false);
  const [engineLinesHeight, setEngineLinesHeight] = useState(0);

  const orientation = orientationOverride || settings.orientation;
  const engineEnabled = Boolean(settings.engineEnabled) && !blindfold;
  const coordinatesVisible = settings.coordinatesVisible;

  // Run the engine internally when no external eval is provided.
  // This keeps rapid Stockfish state updates isolated to ChessWorkspace's render tree,
  // preventing parent screens from re-rendering on every Stockfish info line.
  const internalEngineEnabled = engineEnabled && currentEval === undefined;
  const { evaluation: internalEval } = useEngine(fen, internalEngineEnabled);
  const activeEval = currentEval !== undefined ? currentEval : internalEval;

  // Show eval bar when engine is on OR when pre-computed evals are provided (e.g. game review)
  const hasPrecomputedEval = currentEval !== undefined;
  const evalBarVisible = engineEnabled || hasPrecomputedEval;

  const configuredLines = useStore(s => s.reviewSettings.engine.multiPV);
  const engineLineCount = hasPrecomputedEval
    ? Math.max(currentEval?.lines?.length ?? 0, ...moveEvals.map(m => m.evaluation?.lines?.length ?? 0))
    : engineEnabled ? configuredLines : 0;

  const isWideScreen = Boolean(sidePanel) || (width > 700 && width > height);

  // Board fills available width, capped by height so it stays on screen.
  // The eval bar occupies 10px + 3px gap to the left of the board.
  const EVAL_BAR_WIDTH = 13;
  const evalBarReserved = evalBarVisible ? EVAL_BAR_WIDTH : 0;
  const boardBorder = 4; // 2px border each side

  const currentComment = moveTree?.isAtStart()
    ? moveTree.getRootComment()
    : moveTree?.getCurrentNode()?.comment;

  const halfWindow = width * 0.5 - evalBarReserved - boardBorder;
  const heightBudget = maxHeight === undefined
    ? height - 80 - verticalOffset
    : maxHeight - (engineLineCount > 0 ? engineLinesHeight : 0) - (moveTree ? COMMENT_RESERVE : 0) - boardBorder - STACK_GAPS;
  const availableForBoard = sidePanel && maxBoardSize
    ? maxBoardSize
    : Math.min(isWideScreen ? halfWindow : width - evalBarReserved - boardBorder, heightBudget);

  // Board size setting scales the board down from max available.
  // XL = 100% (current behavior), smaller sizes free up space for move history / tabs.
  const BOARD_SIZE_SCALE: Record<string, number> = {
    tiny: 0.55, small: 0.65, medium: 0.78, large: 0.9, xlarge: 1.0,
  };
  const sizeScale = BOARD_SIZE_SCALE[settings.boardSize] ?? 1.0;

  const cappedForBoard = maxBoardSize ? Math.min(availableForBoard, maxBoardSize) : availableForBoard;
  const actualBoardSize = Math.max(140, Math.floor(cappedForBoard * sizeScale));

  // Only recompute flat moves when the tree structure changes (add/delete/promote),
  // NOT on every navigation. This avoids O(n) work on each arrow-key press.
  const structureVersion = moveTree?.structureVersion ?? 0;
  const flatMoves = useMemo(
    () => (moveTree ? moveTree.getFlatMoves() : []),
    [moveTree, structureVersion] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const currentNode = moveTree?.getCurrentNode();
  const pgnarrows = currentNode?.arrows;
  const candidateArrows = useCandidateMoves(fen, candidateSource, opponentBookId, opponentColor);

  const nagBadge = useMemo(() => {
    if (!currentNode?.nags?.length) return undefined;
    const symbol = NAG_SYMBOLS[currentNode.nags[0]];
    if (!symbol) return undefined;
    // Derive destination square from SAN using last [a-h][1-8] match
    const san = currentNode.san;
    const matches = san.match(/[a-h][1-8]/g);
    if (!matches || matches.length === 0) return undefined;
    const square = matches[matches.length - 1];
    return { square, symbol };
  }, [currentNode]);

  const commentBox = Boolean(currentComment) && (
    <View style={styles.commentBox}>
      <ScrollView
        style={[styles.commentScroll, Boolean(sidePanel) && actualBoardSize < SHORT_BOARD && styles.commentScrollCompact]}
        contentContainerStyle={{ paddingBottom: 8 }}
        nestedScrollEnabled
        showsVerticalScrollIndicator={true}
      >
        <Text style={styles.commentText}>{currentComment}</Text>
      </ScrollView>
    </View>
  );

  return (
    // Wide: flex:1 to fill parent. Narrow: no flex so it sizes to content (works in ScrollViews).
    <View style={[styles.container, isWideScreen && styles.containerWide]}>
      {/* Row in wide mode, column in narrow mode */}
      <View style={[styles.mainContent, isWideScreen && styles.mainContentWide]}>

        {/* ── Left / top: board + optional eval bar ── */}
        <View style={!isWideScreen && styles.boardSection}>
          <View style={styles.boardRow}>
            {evalBarVisible && (
              <EvalBar
                currentEval={activeEval}
                orientation={orientation}
                moveHistory={moveEvals}
                currentMoveIndex={currentMoveIndexOverride ?? flatMoves.findIndex(m => m.id === currentNodeId)}
                keyMoves={keyMoves}
                height={actualBoardSize}
                visible={evalBarVisible}
              />
            )}
            {blindfold && !blindfold.peeking ? (
              <BlindfoldBoard
                fen={fen}
                onMove={onMove}
                orientation={orientation}
                showCoordinates={coordinatesVisible}
                disabled={disabled}
                boardSize={actualBoardSize}
              />
            ) : <InteractiveChessBoard
              fen={fen}
              onMove={onMove}
              orientation={orientation}
              showCoordinates={coordinatesVisible}
              disabled={disabled || Boolean(blindfold)}
              boardSizePixels={actualBoardSize}
              bestMove={hintArrow || (evalBarVisible ? activeEval?.bestMove : undefined)}
              arrowColor={hintArrow ? (hintArrowColor || 'rgba(198, 40, 40, 0.75)') : undefined}
              pgnarrows={pgnarrows}
              candidateArrows={candidateArrows}
              nagBadge={nagBadge}
            />}
          </View>
        </View>

        {/* ── Wide: right column ── */}
        {isWideScreen && (Boolean(sidePanel) || engineLineCount > 0) && (
          <View style={[styles.rightColumn, { height: sidePanelHeight ?? actualBoardSize }]}>
            {engineLineCount > 0 && (
              <View style={styles.engineLinesWide}>
                <EngineLines evaluation={activeEval} lineCount={engineLineCount} />
              </View>
            )}
            {sidePanel && commentBox}
            {sidePanel}
          </View>
        )}

        {/* ── Narrow: engine lines below board ── */}
        {!isWideScreen && engineLineCount > 0 && (
          <View style={styles.engineLinesNarrow} onLayout={e => setEngineLinesHeight(e.nativeEvent.layout.height)}>
            <EngineLines evaluation={activeEval} lineCount={engineLineCount} />
          </View>
        )}
      </View>

      {showSettingsGear && (
        <TouchableOpacity
          onPress={() => setSettingsVisible(true)}
          style={styles.floatingGear}
        >
          <Icon name="settings" color={colors.textSecondary} />
        </TouchableOpacity>
      )}

      {/* Comment — spans full width, except beside a side panel */}
      {!sidePanel && commentBox}

      <SettingsModal
        visible={settingsVisible}
        onClose={() => setSettingsVisible(false)}
        screenKey={screenKey}
        currentSettings={settings}
      />
    </View>
  );
};

const useStyles = createStyles(colors => ({
  // Narrow: no flex so height = content (works inside ScrollViews)
  container: {
    paddingTop: 4,
    alignItems: 'center',
    flexShrink: 1,
  },
  // Wide: fill the parent flex container
  containerWide: {
    flex: 1,
    alignItems: 'stretch',
  },
  mainContent: {
    alignSelf: 'stretch',
    gap: 4,
  },
  mainContentWide: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  boardSection: {
    alignSelf: 'center',
  },
  boardRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  commentBox: {
    alignSelf: 'stretch',
    marginHorizontal: 8,
    marginTop: 4,
    flexShrink: 1,
    backgroundColor: colors.surface,
    borderRadius: 10,
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
  },
  commentScroll: {
    maxHeight: 100,
    padding: 6,
  },
  commentScrollCompact: {
    maxHeight: 56,
  },
  commentText: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 19,
  },
  rightColumn: {
    flex: 1,
    minWidth: 200,
    flexDirection: 'column',
  },
  engineLinesWide: {
    width: '100%',
    paddingHorizontal: 4,
    marginBottom: 6,
  },
  engineLinesNarrow: {
    alignSelf: 'stretch',
    marginHorizontal: 8,
  },
  floatingGear: {
    alignSelf: 'center',
    marginTop: 4,
    padding: 6,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
}));

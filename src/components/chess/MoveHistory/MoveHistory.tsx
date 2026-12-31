/**
 * Move History Component - Displays game moves with variations and navigation
 */

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Modal,
  Pressable,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { FlatMove } from '../../../utils/MoveTree';
import { MoveNavBar } from './MoveNavBar';
import { NAG_SYMBOLS } from '@utils/nagSymbols';
import { buildMoveRows, keepInWindow, windowAround, MoveRow, WINDOW_ROWS } from '@utils/moveRows';
import { Icon } from '@components/Icon';
import { createStyles, useColors } from '@/theme';

interface MoveHistoryProps {
  moves: FlatMove[];
  currentNodeId: string | null;
  onNavigate: (nodeId: string | null) => void;
  onGoBack: () => void;
  onGoForward: () => void;
  onGoToStart: () => void;
  onGoToEnd: () => void;
  onPromoteToMainLine?: (nodeId: string) => void;
  onMarkCritical?: (nodeId: string, isCritical: boolean) => void;
  onAddComment?: (nodeId: string) => void;
  onDeleteMove?: (nodeId: string) => void;
  onSettingsPress?: () => void;
  /** Play against the computer from the position after this move. */
  onPlayFrom?: (nodeId: string) => void;
  /** Save the line this move belongs to as one of the user's games. */
  onAddToMyGames?: (nodeId: string) => void;
  canGoBack: boolean;
  canGoForward: boolean;
}

interface MoveRowViewProps {
  row: MoveRow;
  /** Null unless the current move is in this row, so navigating redraws only two rows. */
  currentNodeId: string | null;
  onPress: (nodeId: string) => void;
  onMenu: (move: FlatMove, event: any) => void;
  onPlaced: (key: string, y: number) => void;
}

const MoveRowView = React.memo(function MoveRowView({ row, currentNodeId, onPress, onMenu, onPlaced }: MoveRowViewProps) {
  const styles = useStyles();
  const colors = useColors();
  const renderMove = (move: FlatMove, index: number) => {
    const isCurrent = currentNodeId === move.id;
    const hasComment = move.comment && move.comment.trim() !== '';

    let moveNumberText = '';
    if (!move.isBlack) {
      moveNumberText = `${move.moveNumber}.`;
    } else if (move.needsMoveNumber || index === 0) {
      moveNumberText = `${move.moveNumber}...`;
    }

    return (
      <View
        key={move.id}
        // @ts-expect-error - onContextMenu exists on web
        onContextMenu={Platform.OS === 'web' ? (e: any) => onMenu(move, e) : undefined}
      >
        <TouchableOpacity
          style={[styles.moveContainer, isCurrent && styles.currentMoveContainer]}
          onPress={() => onPress(move.id)}
          onLongPress={(e) => onMenu(move, e)}
          delayLongPress={500}
        >
          {move.isCritical && (
            <Icon name="star" color={colors.warningText} size={12} />
          )}
          {moveNumberText !== '' && (
            <Text style={[styles.moveNumber, !move.isMainLine && styles.variationText]}>
              {moveNumberText}
            </Text>
          )}
          <Text style={[
            styles.moveText,
            isCurrent && styles.currentMoveText,
            !move.isMainLine && styles.variationText,
          ]}>
            {move.san}
          </Text>
          {move.nags && move.nags.length > 0 && (
            <Text style={styles.nagSymbol}>
              {move.nags.map(n => NAG_SYMBOLS[n] || `$${n}`).join('')}
            </Text>
          )}
          {hasComment && (
            <Icon name="comment" color={colors.accentText} size={11} />
          )}
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View
      style={[styles.row, row.depth > 0 && { marginLeft: (row.depth - 1) * 8 }]}
      onLayout={(e) => onPlaced(row.key, e.nativeEvent.layout.y)}
    >
      {row.opensVariation && <Text style={styles.variationBracket}>(</Text>}
      {row.moves.map(renderMove)}
      {row.closes > 0 && <Text style={styles.variationBracket}>{')'.repeat(row.closes)}</Text>}
    </View>
  );
});

const MoveHistoryInner: React.FC<MoveHistoryProps> = ({
  moves,
  currentNodeId,
  onNavigate,
  onGoBack,
  onGoForward,
  onGoToStart,
  onGoToEnd,
  onPromoteToMainLine,
  onMarkCritical,
  onAddComment,
  onDeleteMove,
  onSettingsPress,
  onPlayFrom,
  onAddToMyGames,
  canGoBack,
  canGoForward,
}) => {
  const styles = useStyles();
  const [contextMenu, setContextMenu] = useState<{ nodeId: string; isCritical: boolean; isVariation: boolean; x: number; y: number } | null>(null);
  const scrollViewRef = useRef<ScrollView>(null);
  const rowTops = useRef(new Map<string, number>());

  const rows = useMemo(() => buildMoveRows(moves), [moves]);
  const rowIndexById = useMemo(() => {
    const index = new Map<string, number>();
    rows.forEach((row, i) => row.moves.forEach(move => index.set(move.id, i)));
    return index;
  }, [rows]);
  const currentRow = (currentNodeId && rowIndexById.get(currentNodeId)) || 0;

  // Only a window of rows is drawn; a large chapter is too many views to hold at once
  const [range, setRange] = useState(() => windowAround(currentRow));
  const [shownRow, setShownRow] = useState(currentRow);
  if (shownRow !== currentRow) {
    setShownRow(currentRow);
    setRange(keepInWindow(range, currentRow, rows.length));
  }

  const currentKey = rows[currentRow]?.key;
  const currentKeyRef = useRef(currentKey);
  currentKeyRef.current = currentKey;

  const scrollToY = (y: number) => scrollViewRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: false });

  useEffect(() => {
    const y = currentKey === undefined ? undefined : rowTops.current.get(currentKey);
    if (y !== undefined) scrollToY(y);
  }, [currentKey, currentNodeId]);

  // A row moves when the window shifts, after the effect above has already run
  const handlePlaced = useCallback((key: string, y: number) => {
    rowTops.current.set(key, y);
    if (key === currentKeyRef.current) scrollToY(y);
  }, []);

  // Rows are memoized, so their callbacks must not change with the screen's handlers
  const onNavigateRef = useRef(onNavigate);
  onNavigateRef.current = onNavigate;
  const handlePress = useCallback((nodeId: string) => onNavigateRef.current(nodeId), []);

  const window = useWindowDimensions();
  const hasMenu = Boolean(onPromoteToMainLine || onMarkCritical || onAddComment || onDeleteMove || onPlayFrom || onAddToMyGames);
  const handleContextMenu = useCallback((move: FlatMove, event: any) => {
    event.preventDefault?.();
    if (!hasMenu) return;

    // Get position for context menu
    const x = event.nativeEvent?.pageX || event.pageX || 100;
    const y = event.nativeEvent?.pageY || event.pageY || 100;

    setContextMenu({ nodeId: move.id, isCritical: move.isCritical || false, isVariation: !move.isMainLine, x, y });
  }, [hasMenu]);

  const handlePromote = () => {
    if (contextMenu && onPromoteToMainLine) {
      onPromoteToMainLine(contextMenu.nodeId);
    }
    setContextMenu(null);
  };

  const handlePlayFrom = () => {
    if (contextMenu && onPlayFrom) {
      onPlayFrom(contextMenu.nodeId);
    }
    setContextMenu(null);
  };

  const handleAddToMyGames = () => {
    if (contextMenu && onAddToMyGames) {
      onAddToMyGames(contextMenu.nodeId);
    }
    setContextMenu(null);
  };

  const handleMarkCritical = () => {
    if (contextMenu && onMarkCritical) {
      onMarkCritical(contextMenu.nodeId, !contextMenu.isCritical);
    }
    setContextMenu(null);
  };

  const handleAddComment = () => {
    if (contextMenu && onAddComment) {
      onAddComment(contextMenu.nodeId);
    }
    setContextMenu(null);
  };

  const handleDeleteMove = () => {
    if (contextMenu && onDeleteMove) {
      onDeleteMove(contextMenu.nodeId);
    }
    setContextMenu(null);
  };

  return (
    <View style={styles.container}>
      <ScrollView
        ref={scrollViewRef}
        style={styles.moveList}
        contentContainerStyle={styles.moveListContent}
        showsVerticalScrollIndicator={true}
      >
        {rows.length === 0 && <Text style={styles.emptyText}>No moves yet</Text>}
        {range.start > 0 && (
          <TouchableOpacity
            style={styles.moreButton}
            onPress={() => setRange({ ...range, start: Math.max(0, range.start - WINDOW_ROWS) })}
          >
            <Text style={styles.moreText}>Show earlier moves</Text>
          </TouchableOpacity>
        )}
        {rows.slice(range.start, range.end).map(row => (
          <MoveRowView
            key={row.key}
            row={row}
            currentNodeId={row.key === currentKey ? currentNodeId : null}
            onPress={handlePress}
            onMenu={handleContextMenu}
            onPlaced={handlePlaced}
          />
        ))}
        {range.end < rows.length && (
          <TouchableOpacity
            style={styles.moreButton}
            onPress={() => setRange({ ...range, end: range.end + WINDOW_ROWS })}
          >
            <Text style={styles.moreText}>Show later moves</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      <MoveNavBar
        onGoBack={onGoBack}
        onGoForward={onGoForward}
        onGoToStart={onGoToStart}
        onGoToEnd={onGoToEnd}
        onSettingsPress={onSettingsPress}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
      />

      {/* Context Menu Modal */}
      <Modal
        visible={contextMenu !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setContextMenu(null)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setContextMenu(null)}>
          <View
            style={[
              styles.contextMenu,
              contextMenu && {
                // Away from the nearest edges, so every item stays on screen
                ...(contextMenu.y > window.height / 2 ? { bottom: window.height - contextMenu.y } : { top: contextMenu.y }),
                ...(contextMenu.x > window.width / 2 ? { right: window.width - contextMenu.x } : { left: contextMenu.x }),
              },
            ]}
          >
            {onPlayFrom && (
              <TouchableOpacity style={styles.contextMenuItem} onPress={handlePlayFrom}>
                <Text style={styles.contextMenuText}>Play from position</Text>
              </TouchableOpacity>
            )}
            {onAddToMyGames && (
              <TouchableOpacity style={styles.contextMenuItem} onPress={handleAddToMyGames}>
                <Text style={styles.contextMenuText}>Add to My Games</Text>
              </TouchableOpacity>
            )}
            {onPromoteToMainLine && (
              <TouchableOpacity
                style={styles.contextMenuItem}
                onPress={handlePromote}
                disabled={!contextMenu?.isVariation}
              >
                <Text style={[styles.contextMenuText, !contextMenu?.isVariation && styles.contextMenuTextDisabled]}>
                  Make main line
                </Text>
              </TouchableOpacity>
            )}
            {onMarkCritical && (
              <TouchableOpacity style={styles.contextMenuItem} onPress={handleMarkCritical}>
                <Text style={styles.contextMenuText}>
                  {contextMenu?.isCritical ? 'Unmark as critical' : 'Mark as critical'}
                </Text>
              </TouchableOpacity>
            )}
            {onAddComment && (
              <TouchableOpacity style={styles.contextMenuItem} onPress={handleAddComment}>
                <Text style={styles.contextMenuText}>Add comment</Text>
              </TouchableOpacity>
            )}
            {onDeleteMove && (
              <TouchableOpacity style={styles.contextMenuItem} onPress={handleDeleteMove}>
                <Text style={[styles.contextMenuText, styles.contextMenuTextDestructive]}>Delete move</Text>
              </TouchableOpacity>
            )}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
};

export const MoveHistory = React.memo(MoveHistoryInner, (prev, next) => {
  return prev.moves === next.moves
    && prev.currentNodeId === next.currentNodeId
    && prev.canGoBack === next.canGoBack
    && prev.canGoForward === next.canGoForward;
});

const useStyles = createStyles(colors => ({
  container: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 6,
    minWidth: 160,
    minHeight: 110,
    flex: 1,
  },
  moveList: {
    flex: 1,
    marginBottom: 4,
    overflow: 'hidden',
  },
  moveListContent: {
    flexGrow: 1,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    paddingHorizontal: 4,
    marginVertical: 1,
  },
  moreButton: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  moreText: {
    color: colors.accentText,
    fontSize: 13,
  },
  emptyText: {
    color: colors.textMuted,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: 8,
    fontSize: 14,
  },
  moveContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 6,
    marginRight: 2,
  },
  currentMoveContainer: {
    backgroundColor: colors.accentMuted,
    borderRadius: 6,
  },
  moveNumber: {
    color: colors.textMuted,
    fontSize: 13,
    marginRight: 1,
  },
  moveText: {
    color: colors.text,
    fontSize: 14,
    fontFamily: 'monospace',
  },
  currentMoveText: {
    fontWeight: '700',
    color: colors.text,
  },
  variationText: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  variationBracket: {
    color: colors.textMuted,
    fontSize: 13,
    marginHorizontal: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
  },
  contextMenu: {
    position: 'absolute',
    backgroundColor: colors.surfaceRaised,
    borderRadius: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
    minWidth: 150,
  },
  contextMenuItem: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  contextMenuText: {
    color: colors.text,
    fontSize: 14,
  },
  contextMenuTextDisabled: {
    color: colors.textMuted,
  },
  contextMenuTextDestructive: {
    color: colors.dangerText,
  },
  nagSymbol: {
    color: colors.warningText,
    fontSize: 13,
    marginLeft: 1,
    fontWeight: '700',
  },
}));

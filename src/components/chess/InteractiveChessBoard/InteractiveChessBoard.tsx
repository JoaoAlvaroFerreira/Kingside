/**
 * Interactive Chess Board Component - Tap or drag pieces to move
 *
 * Performance optimizations:
 * - Piece artwork is bundled and parsed synchronously, so a piece is painted
 *   in the same frame its square mounts (see pieceAssets.ts)
 * - MemoizedSquare skips re-render when piece/highlight state unchanged
 * - Drag state stored in refs so PanResponder isn't recreated mid-drag
 * - Move animation smooths piece transitions between squares
 * - Drag overlay persists until new FEN arrives to eliminate blink gap
 */

import React, { useState, useMemo, useRef, useCallback, useEffect, useLayoutEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  useWindowDimensions,
  PanResponder,
  Animated,
  GestureResponderEvent,
  Pressable,
  PanResponderGestureState,
} from 'react-native';
import { SvgXml, Svg, Path } from 'react-native-svg';
import { Chess } from 'chess.js';
import { PIECE_SET_SVGS, PieceSetId } from '../boardTheme';
import { useStore } from '@store';

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
const PROMOTION_PIECES: PromotionPiece[] = ['q', 'r', 'b', 'n'];
const PIECE_NAMES = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' };

interface InteractiveChessBoardProps {
  fen: string;
  onMove?: (from: string, to: string, promotion?: PromotionPiece) => void;
  orientation?: 'white' | 'black';
  showCoordinates?: boolean;
  disabled?: boolean;
  boardSizePixels?: number;
  bestMove?: string;
  arrowColor?: string;
  pgnarrows?: Array<{ from: string; to: string; color: string }>;
  /** Candidate continuations. `weight` in [0,1] drives thickness and opacity. */
  candidateArrows?: Array<{ from: string; to: string; color: string; weight: number }>;
  nagBadge?: { square: string; symbol: string };
}

const squareToCenterPixel = (square: string, squareSize: number, orientation: 'white' | 'black') => {
  const file = square.charCodeAt(0) - 97;
  const rank = parseInt(square[1]) - 1;
  const displayFile = orientation === 'white' ? file : 7 - file;
  const displayRank = orientation === 'white' ? 7 - rank : rank;
  return {
    x: (displayFile + 0.5) * squareSize,
    y: (displayRank + 0.5) * squareSize,
  };
};

/** `scale` thins the arrow without moving its endpoints — used to rank candidate moves. */
const getArrowPath = (x1: number, y1: number, x2: number, y2: number, squareSize: number, scale: number = 1): string => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len === 0) return '';

  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;

  const shaftW = squareSize * 0.18 * scale;
  const headLen = squareSize * 0.38 * scale;
  const headW = squareSize * 0.38 * scale;

  const sx = x2 - ux * headLen;
  const sy = y2 - uy * headLen;

  const pts = [
    [x1  + px * shaftW / 2, y1  + py * shaftW / 2],
    [sx  + px * shaftW / 2, sy  + py * shaftW / 2],
    [sx  + px * headW  / 2, sy  + py * headW  / 2],
    [x2, y2],
    [sx  - px * headW  / 2, sy  - py * headW  / 2],
    [sx  - px * shaftW / 2, sy  - py * shaftW / 2],
    [x1  - px * shaftW / 2, y1  - py * shaftW / 2],
  ];

  return `M ${pts[0][0]} ${pts[0][1]} ` +
    pts.slice(1).map(p => `L ${p[0]} ${p[1]}`).join(' ') + ' Z';
};

const getPieceKey = (color: string, type: string): string => {
  return `${color}${type.toUpperCase()}`;
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

// --- Memoized sub-components ---

const MemoizedPiece = React.memo(({ pieceKey, size, pieceSet }: { pieceKey: string; size: number; pieceSet: PieceSetId }) => (
  <SvgXml xml={PIECE_SET_SVGS[pieceSet][pieceKey]} width={size} height={size} />
), (prev, next) => prev.pieceKey === next.pieceKey && prev.size === next.size && prev.pieceSet === next.pieceSet);
MemoizedPiece.displayName = 'MemoizedPiece';

interface SquareProps {
  squareName: string;
  pieceKey: string | null;
  isLight: boolean;
  lightColor: string;
  darkColor: string;
  pieceSet: PieceSetId;
  isSelected: boolean;
  isValidMove: boolean;
  isDragSource: boolean;
  hasPiece: boolean;
  squareSize: number;
  isAnimatingTo: boolean;
  fileLabel?: string;
  rankLabel?: string;
}

const MemoizedSquare = React.memo(({
  pieceKey,
  isLight,
  lightColor,
  darkColor,
  pieceSet,
  isSelected,
  isValidMove,
  isDragSource,
  hasPiece,
  squareSize,
  isAnimatingTo,
  fileLabel,
  rankLabel,
}: SquareProps) => {
  const showPiece = pieceKey && !isDragSource && !isAnimatingTo;
  const labelStyle = {
    color: isLight ? darkColor : lightColor,
    fontSize: squareSize * 0.2,
    lineHeight: squareSize * 0.24,
  };
  return (
    <View
      style={[
        styles.square,
        { width: squareSize, height: squareSize },
        { backgroundColor: isLight ? lightColor : darkColor },
      ]}
    >
      {isSelected && <View pointerEvents="none" style={styles.selectedOverlay} />}
      {isValidMove && <View pointerEvents="none" style={styles.validMoveOverlay} />}
      {rankLabel && <Text style={[styles.rankLabel, labelStyle]}>{rankLabel}</Text>}
      {fileLabel && <Text style={[styles.fileLabel, labelStyle]}>{fileLabel}</Text>}
      {showPiece && <MemoizedPiece pieceKey={pieceKey} size={squareSize * 0.85} pieceSet={pieceSet} />}
      {isValidMove && !hasPiece && <View style={styles.validMoveDot} />}
      {isValidMove && hasPiece && !isDragSource && (
        <View style={[styles.captureRing, { width: squareSize - 6, height: squareSize - 6 }]} />
      )}
    </View>
  );
}, (prev, next) =>
  prev.pieceKey === next.pieceKey &&
  prev.isLight === next.isLight &&
  prev.lightColor === next.lightColor &&
  prev.darkColor === next.darkColor &&
  prev.pieceSet === next.pieceSet &&
  prev.isSelected === next.isSelected &&
  prev.isValidMove === next.isValidMove &&
  prev.isDragSource === next.isDragSource &&
  prev.hasPiece === next.hasPiece &&
  prev.squareSize === next.squareSize &&
  prev.isAnimatingTo === next.isAnimatingTo &&
  prev.fileLabel === next.fileLabel &&
  prev.rankLabel === next.rankLabel
);
MemoizedSquare.displayName = 'MemoizedSquare';

// --- Animation types ---

interface MoveAnimation {
  pieceKey: string;
  fromSquare: string;
  toSquare: string;
  progress: Animated.Value;
}

export const InteractiveChessBoard: React.FC<InteractiveChessBoardProps> = ({
  fen,
  onMove,
  orientation = 'white',
  showCoordinates = true,
  disabled = false,
  boardSizePixels,
  bestMove,
  arrowColor = 'rgba(39, 174, 96, 0.7)',
  pgnarrows,
  candidateArrows,
  nagBadge,
}) => {
  const boardTheme = useStore(st => st.boardTheme);
  const pieceSet = boardTheme.pieceSet;
  const { width, height } = useWindowDimensions();

  const boardSize = boardSizePixels || Math.min(Math.min(width, height) - 40, 480);
  const squareSize = boardSize / 8;

  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [validMoves, setValidMoves] = useState<string[]>([]);
  // Render-visible drag overlay state
  const [dragOverlay, setDragOverlay] = useState<{ piece: string; position: Animated.ValueXY } | null>(null);
  // Move animation state
  const [moveAnim, setMoveAnim] = useState<MoveAnimation | null>(null);

  // Refs for drag state (read by PanResponder without recreating it)
  const draggingFromRef = useRef<string | null>(null);
  const draggingPieceRef = useRef<string | null>(null);
  const dragPositionRef = useRef(new Animated.ValueXY());

  // "Ghost" overlay: keeps showing the dropped piece at destination until FEN updates
  const [dropGhost, setDropGhost] = useState<{ piece: string; square: string } | null>(null);
  // A pawn move to the last rank, waiting for the piece to be picked
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);
  const prevFenRef = useRef(fen);
  const fenRef = useRef(fen);
  fenRef.current = fen;

  const boardRef = useRef<View>(null);
  const boardOrigin = useRef({ x: 0, y: 0 });

  const game = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const board = useMemo(() => game.board(), [game]);
  const currentTurn = game.turn();

  const filesArray = useMemo(
    () => orientation === 'white' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0],
    [orientation]
  );
  const ranksArray = useMemo(
    () => orientation === 'white' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0],
    [orientation]
  );

  // Stable refs for values PanResponder needs
  const boardDataRef = useRef({ board, currentTurn, squareSize, filesArray, ranksArray, onMove, disabled });
  boardDataRef.current = { board, currentTurn, squareSize, filesArray, ranksArray, onMove, disabled };

  const selectedSquareRef = useRef(selectedSquare);
  selectedSquareRef.current = selectedSquare;
  const validMovesRef = useRef(validMoves);
  validMovesRef.current = validMoves;

  // Clear drop ghost when FEN changes (new position arrived)
  useEffect(() => {
    if (fen !== prevFenRef.current) {
      prevFenRef.current = fen;
      setDropGhost(null);
      setPromotion(null);
    }
  }, [fen]);

  // Detect move by comparing previous and current FEN, then animate
  // Before paint, or the piece flashes at its destination for a frame first
  const prevBoardRef = useRef(board);
  useLayoutEffect(() => {
    const prev = prevBoardRef.current;
    prevBoardRef.current = board;

    // Skip animation if a drag just completed (drop ghost handles visual continuity)
    if (dropGhost) return;

    // Find a piece that moved: present in prev but missing in current at same square
    let movedPiece: string | null = null;
    let fromSq: string | null = null;
    let toSq: string | null = null;

    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const prevP = prev[r]?.[f];
        const currP = board[r]?.[f];
        if (prevP && !currP) {
          fromSq = `${FILES[f]}${RANKS[r]}`;
          movedPiece = getPieceKey(prevP.color, prevP.type);
        }
        if (currP && (!prevP || prevP.color !== currP.color || prevP.type !== currP.type)) {
          toSq = `${FILES[f]}${RANKS[r]}`;
          if (!movedPiece && currP) {
            movedPiece = getPieceKey(currP.color, currP.type);
          }
        }
      }
    }

    if (movedPiece && fromSq && toSq) {
      const progress = new Animated.Value(0);
      setMoveAnim({ pieceKey: movedPiece, fromSquare: fromSq, toSquare: toSq, progress });
      Animated.timing(progress, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true,
      }).start(() => {
        setMoveAnim(current => (current?.progress === progress ? null : current));
      });
    }
  }, [board]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLayout = useCallback(() => {
    boardRef.current?.measure((_x, _y, _w, _h, pageX, pageY) => {
      boardOrigin.current = { x: pageX, y: pageY };
    });
  }, []);

  const getSquareName = useCallback((file: number, rank: number): string => {
    return `${FILES[file]}${RANKS[rank]}`;
  }, []);

  const getSquareFromPosition = useCallback((x: number, y: number): string | null => {
    const { squareSize: sz, filesArray: fa, ranksArray: ra } = boardDataRef.current;
    const fileIndex = Math.floor(x / sz);
    const rankIndex = Math.floor(y / sz);

    if (fileIndex < 0 || fileIndex > 7 || rankIndex < 0 || rankIndex > 7) return null;

    const file = fa[fileIndex];
    const rank = ra[rankIndex];
    return `${FILES[file]}${RANKS[rank]}`;
  }, []);

  const getValidMoves = useCallback((squareName: string): string[] => {
    try {
      const moves = game.moves({ square: squareName as any, verbose: true });
      return moves.map((m: any) => m.to);
    } catch {
      return [];
    }
  }, [game]);

  const executeMove = useCallback((from: string, to: string) => {
    const { onMove: cb } = boardDataRef.current;
    if (!cb) return;

    const movingPiece = game.get(from as any);
    const toRank = to[1];

    if (movingPiece?.type === 'p' && (toRank === '8' || toRank === '1')) {
      setPromotion({ from, to });
    } else {
      cb(from, to);
    }
  }, [game]);

  const handleTap = useCallback((squareName: string) => {
    const { board: b, currentTurn: turn, disabled: dis } = boardDataRef.current;
    if (dis) return;

    const fileIdx = FILES.indexOf(squareName[0]);
    const rankIdx = RANKS.indexOf(squareName[1]);
    const piece = b[rankIdx]?.[fileIdx];
    const sel = selectedSquareRef.current;
    const vm = validMovesRef.current;

    if (sel) {
      if (sel === squareName) {
        setSelectedSquare(null);
        setValidMoves([]);
        return;
      }

      if (piece && piece.color === turn) {
        setSelectedSquare(squareName);
        setValidMoves(getValidMoves(squareName));
        return;
      }

      if (vm.includes(squareName)) {
        executeMove(sel, squareName);
      }
      setSelectedSquare(null);
      setValidMoves([]);
    } else if (piece && piece.color === turn) {
      setSelectedSquare(squareName);
      setValidMoves(getValidMoves(squareName));
    }
  }, [getValidMoves, executeMove]);

  // measure() answers asynchronously, and the origin from onLayout is wrong if the screen was
  // still sliding in. Callbacks run in call order, so a release still follows its grant.
  const withBoardOrigin = useCallback((action: () => void) => {
    const board = boardRef.current;
    if (!board) return;
    board.measure((_x, _y, _w, _h, pageX, pageY) => {
      boardOrigin.current = { x: pageX, y: pageY };
      action();
    });
  }, []);

  // PanResponder created once — reads all mutable state from refs
  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !boardDataRef.current.disabled,
    onMoveShouldSetPanResponder: () => !boardDataRef.current.disabled,

    onPanResponderGrant: (evt: GestureResponderEvent) => {
      const { pageX, pageY } = evt.nativeEvent;
      withBoardOrigin(() => {
      const { board: b, currentTurn: turn, squareSize: sz, filesArray: fa, ranksArray: ra, disabled: dis } = boardDataRef.current;
      if (dis) return;

      const relX = pageX - boardOrigin.current.x;
      const relY = pageY - boardOrigin.current.y;

      const square = getSquareFromPosition(relX, relY);
      if (!square) return;

      const fileIdx = FILES.indexOf(square[0]);
      const rankIdx = RANKS.indexOf(square[1]);
      const piece = b[rankIdx]?.[fileIdx];

      if (piece && piece.color === turn) {
        const pieceKey = getPieceKey(piece.color, piece.type);
        draggingFromRef.current = square;
        draggingPieceRef.current = pieceKey;
        setValidMoves(getValidMoves(square));

        const displayFileIdx = fa.indexOf(fileIdx);
        const displayRankIdx = ra.indexOf(rankIdx);
        dragPositionRef.current.setValue({
          x: displayFileIdx * sz,
          y: displayRankIdx * sz,
        });
        setDragOverlay({ piece: pieceKey, position: dragPositionRef.current });
      }
      });
    },

    onPanResponderMove: (evt: GestureResponderEvent, _gestureState: PanResponderGestureState) => {
      if (!draggingFromRef.current) return;

      const { squareSize: sz } = boardDataRef.current;
      const touch = evt.nativeEvent;
      const relX = touch.pageX - boardOrigin.current.x;
      const relY = touch.pageY - boardOrigin.current.y;
      dragPositionRef.current.setValue({
        x: relX - sz / 2,
        y: relY - sz / 2,
      });
    },

    onPanResponderRelease: (evt: GestureResponderEvent, _gestureState: PanResponderGestureState) => {
      const { pageX, pageY } = evt.nativeEvent;
      withBoardOrigin(() => {
      const relX = pageX - boardOrigin.current.x;
      const relY = pageY - boardOrigin.current.y;
      const from = draggingFromRef.current;

      if (!from) {
        // Tap, not drag
        const square = getSquareFromPosition(relX, relY);
        if (square) handleTap(square);
        return;
      }

      const targetSquare = getSquareFromPosition(relX, relY);

      if (targetSquare && from) {
        const moves = getValidMoves(from);

        if (moves.includes(targetSquare)) {
          // Valid move: keep ghost at destination until FEN updates. Not for a promotion,
          // which is not a move until the piece is picked.
          const isPromotion = draggingPieceRef.current![1].toLowerCase() === 'p'
            && (targetSquare[1] === '8' || targetSquare[1] === '1');
          if (!isPromotion) {
            setDropGhost({ piece: draggingPieceRef.current!, square: targetSquare });
          }
          const droppedOn = fenRef.current;
          executeMove(from, targetSquare);
          // A screen can refuse the move (a wrong answer in a drill); no new FEN will come
          requestAnimationFrame(() => {
            if (fenRef.current === droppedOn) setDropGhost(null);
          });
        } else if (targetSquare === from) {
          setSelectedSquare(from);
          setValidMoves(moves);
        }
      }

      draggingFromRef.current = null;
      draggingPieceRef.current = null;
      setDragOverlay(null);
      if (!targetSquare || targetSquare !== from) {
        setValidMoves([]);
      }
      });
    },

    onPanResponderTerminate: () => {
      withBoardOrigin(() => {
        draggingFromRef.current = null;
        draggingPieceRef.current = null;
        setDragOverlay(null);
        setValidMoves([]);
      });
    },
  }), [getSquareFromPosition, getValidMoves, executeMove, handleTap, withBoardOrigin]);

  // Compute animation pixel positions
  const animOverlay = useMemo(() => {
    if (!moveAnim) return null;
    const { pieceKey, fromSquare, toSquare, progress } = moveAnim;
    const fromCenter = squareToCenterPixel(fromSquare, squareSize, orientation);
    const toCenter = squareToCenterPixel(toSquare, squareSize, orientation);
    const halfSq = squareSize / 2;
    return {
      pieceKey,
      fromSquare,
      toSquare,
      translateX: progress.interpolate({
        inputRange: [0, 1],
        outputRange: [fromCenter.x - halfSq, toCenter.x - halfSq],
      }),
      translateY: progress.interpolate({
        inputRange: [0, 1],
        outputRange: [fromCenter.y - halfSq, toCenter.y - halfSq],
      }),
    };
  }, [moveAnim, squareSize, orientation]);

  // Compute drop ghost pixel position
  const ghostOverlay = useMemo(() => {
    if (!dropGhost) return null;
    const center = squareToCenterPixel(dropGhost.square, squareSize, orientation);
    return {
      pieceKey: dropGhost.piece,
      x: center.x - squareSize / 2,
      y: center.y - squareSize / 2,
    };
  }, [dropGhost, squareSize, orientation]);

  return (
    <View style={styles.boardContainer}>
      <View style={styles.boardWrapper}>
        <View style={{ position: 'relative' }}>
          <View
            ref={boardRef}
            style={[styles.board, { width: boardSize, height: boardSize }]}
            onLayout={handleLayout}
            {...panResponder.panHandlers}
          >
            {ranksArray.map((rank) => (
              <View key={`rank-${rank}`} style={styles.row}>
                {filesArray.map((file) => {
                  const piece = board[rank]?.[file];
                  const squareName = getSquareName(file, rank);
                  const isLight = (file + rank) % 2 === 0;
                  const isSelected = selectedSquare === squareName;
                  const isValidMove = validMoves.includes(squareName);
                  const isDragSource = draggingFromRef.current === squareName && dragOverlay !== null;
                  const pieceKey = piece ? getPieceKey(piece.color, piece.type) : null;
                  const isAnimatingTo = animOverlay?.toSquare === squareName;

                  return (
                    <MemoizedSquare
                      key={squareName}
                      squareName={squareName}
                      pieceKey={pieceKey}
                      isLight={isLight}
                      lightColor={boardTheme.light}
                      darkColor={boardTheme.dark}
                      pieceSet={pieceSet}
                      isSelected={isSelected}
                      isValidMove={isValidMove}
                      isDragSource={isDragSource}
                      hasPiece={!!piece}
                      squareSize={squareSize}
                      isAnimatingTo={isAnimatingTo}
                      rankLabel={showCoordinates && file === filesArray[0] ? String(8 - rank) : undefined}
                      fileLabel={showCoordinates && rank === ranksArray[7] ? FILES[file] : undefined}
                    />
                  );
                })}
              </View>
            ))}

            {/* Move animation overlay */}
            {animOverlay && (
              <Animated.View
                style={[
                  styles.draggingPiece,
                  {
                    width: squareSize,
                    height: squareSize,
                    transform: [
                      { translateX: animOverlay.translateX },
                      { translateY: animOverlay.translateY },
                    ],
                  },
                ]}
                pointerEvents="none"
              >
                <MemoizedPiece pieceKey={animOverlay.pieceKey} size={squareSize * 0.85} pieceSet={pieceSet} />
              </Animated.View>
            )}

            {/* Drop ghost: keeps piece visible at destination until FEN updates */}
            {ghostOverlay && (
              <View
                style={[
                  styles.draggingPiece,
                  {
                    width: squareSize,
                    height: squareSize,
                    transform: [{ translateX: ghostOverlay.x }, { translateY: ghostOverlay.y }],
                  },
                ]}
                pointerEvents="none"
              >
                <MemoizedPiece pieceKey={ghostOverlay.pieceKey} size={squareSize * 0.85} pieceSet={pieceSet} />
              </View>
            )}

            {/* Drag overlay */}
            {dragOverlay && (
              <Animated.View
                style={[
                  styles.draggingPiece,
                  {
                    width: squareSize,
                    height: squareSize,
                    transform: dragOverlay.position.getTranslateTransform(),
                  },
                ]}
                pointerEvents="none"
              >
                <MemoizedPiece pieceKey={dragOverlay.piece} size={squareSize * 0.95} pieceSet={pieceSet} />
              </Animated.View>
            )}
          </View>

          {/* PGN annotation arrows */}
          {pgnarrows && pgnarrows.length > 0 && (() => {
            const paths = pgnarrows
              .map(a => {
                const from = squareToCenterPixel(a.from, squareSize, orientation);
                const to = squareToCenterPixel(a.to, squareSize, orientation);
                const d = getArrowPath(from.x, from.y, to.x, to.y, squareSize);
                return d ? { d, color: a.color } : null;
              })
              .filter(Boolean) as Array<{ d: string; color: string }>;

            if (paths.length === 0) return null;
            return (
              <View style={[styles.arrowOverlay, { width: boardSize, height: boardSize }]} pointerEvents="none">
                <Svg width={boardSize} height={boardSize} viewBox={`0 0 ${boardSize} ${boardSize}`}>
                  {paths.map((p, i) => (
                    <Path key={i} d={p.d} fill={p.color + 'b3'} />
                  ))}
                </Svg>
              </View>
            );
          })()}

          {/* Candidate-move arrows (repertoire / games), ranked by weight */}
          {candidateArrows && candidateArrows.length > 0 && (() => {
            const paths = candidateArrows
              .map(a => {
                const from = squareToCenterPixel(a.from, squareSize, orientation);
                const to = squareToCenterPixel(a.to, squareSize, orientation);
                // Thinner and more transparent as the move gets rarer, so the ranking is
                // readable at a glance without counting arrows.
                const weight = Math.max(0, Math.min(1, a.weight));
                const d = getArrowPath(from.x, from.y, to.x, to.y, squareSize, 0.55 + 0.45 * weight);
                const alpha = Math.round((0.35 + 0.5 * weight) * 255).toString(16).padStart(2, '0');
                return d ? { d, color: a.color + alpha } : null;
              })
              .filter(Boolean) as Array<{ d: string; color: string }>;

            if (paths.length === 0) return null;
            return (
              <View style={[styles.arrowOverlay, { width: boardSize, height: boardSize }]} pointerEvents="none">
                <Svg width={boardSize} height={boardSize} viewBox={`0 0 ${boardSize} ${boardSize}`}>
                  {paths.map((p, i) => (
                    <Path key={i} d={p.d} fill={p.color} />
                  ))}
                </Svg>
              </View>
            );
          })()}

          {/* Best-move arrow */}
          {bestMove && bestMove.length >= 4 && /^[a-h][1-8][a-h][1-8]/.test(bestMove) && (() => {
            const from = squareToCenterPixel(bestMove.substring(0, 2), squareSize, orientation);
            const to   = squareToCenterPixel(bestMove.substring(2, 4), squareSize, orientation);
            const d    = getArrowPath(from.x, from.y, to.x, to.y, squareSize);
            return d ? (
              <View style={[styles.arrowOverlay, { width: boardSize, height: boardSize }]} pointerEvents="none">
                <Svg width={boardSize} height={boardSize} viewBox={`0 0 ${boardSize} ${boardSize}`}>
                  <Path d={d} fill={arrowColor} />
                </Svg>
              </View>
            ) : null;
          })()}

          {/* NAG badge */}
          {nagBadge && (() => {
            const destCenter = squareToCenterPixel(nagBadge.square, squareSize, orientation);
            const badgeX = destCenter.x + squareSize * 0.15;
            const badgeY = destCenter.y - squareSize * 0.55;
            return (
              <View
                pointerEvents="none"
                style={[
                  styles.nagBadge,
                  {
                    position: 'absolute',
                    left: badgeX - 10,
                    top: badgeY - 10,
                  },
                ]}
              >
                <Text style={styles.nagBadgeText}>{nagBadge.symbol}</Text>
              </View>
            );
          })()}

          {/* Promotion picker; tapping off the pieces takes the move back */}
          {promotion && (
            <Pressable
              style={[styles.promotionOverlay, { width: boardSize, height: boardSize }]}
              onPress={() => setPromotion(null)}
            >
              <View style={styles.promotionRow}>
                {PROMOTION_PIECES.map(piece => (
                  <Pressable
                    key={piece}
                    accessibilityLabel={`Promote to ${PIECE_NAMES[piece]}`}
                    style={styles.promotionChoice}
                    onPress={() => {
                      setPromotion(null);
                      boardDataRef.current.onMove?.(promotion.from, promotion.to, piece);
                    }}
                  >
                    <MemoizedPiece pieceKey={getPieceKey(currentTurn, piece)} size={squareSize} pieceSet={pieceSet} />
                  </Pressable>
                ))}
              </View>
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  promotionOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
    elevation: 20,
  },
  promotionRow: { flexDirection: 'row', gap: 8 },
  promotionChoice: { backgroundColor: '#e0e0e0', borderRadius: 6, padding: 4 },
  boardContainer: {
  },
  boardWrapper: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  board: {
    borderWidth: 2,
    borderColor: '#000',
    overflow: 'hidden',
    position: 'relative',
  },
  row: {
    flexDirection: 'row',
  },
  square: {
    justifyContent: 'center',
    alignItems: 'center',
    margin: 0,
    padding: 0,
    borderWidth: 0,
  },
  rankLabel: {
    position: 'absolute',
    top: 0,
    left: 2,
    fontWeight: '600',
  },
  fileLabel: {
    position: 'absolute',
    bottom: 3,
    right: 5,
    fontWeight: '600',
  },
  // Tints, not opaque fills: a fixed colour vanished on boards of a similar hue
  selectedOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 220, 40, 0.55)',
  },
  validMoveOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(20, 85, 30, 0.35)',
  },
  validMoveDot: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
  },
  captureRing: {
    position: 'absolute',
    borderRadius: 100,
    borderWidth: 3,
    borderColor: 'rgba(0, 0, 0, 0.3)',
  },
  arrowOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 50,
  },
  draggingPiece: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 100,
  },
  nagBadge: {
    backgroundColor: 'rgba(0,0,0,0.75)',
    borderRadius: 4,
    paddingHorizontal: 3,
    paddingVertical: 1,
    minWidth: 20,
    alignItems: 'center',
    zIndex: 60,
  },
  nagBadgeText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: 'bold',
  },
});

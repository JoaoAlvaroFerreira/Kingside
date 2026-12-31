/**
 * An empty board to name a move on: tap the square it leaves, then the one it goes to.
 * It reacts the same to every square, or it would tell where the pieces are.
 */

import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Chess, Square } from 'chess.js';
import { useStore } from '@store';
import { PromotionPicker, PromotionPiece } from '../InteractiveChessBoard/PromotionPicker';

interface BlindfoldBoardProps {
  fen: string;
  /** Also called with moves that are not legal. */
  onMove?: (from: string, to: string, promotion?: PromotionPiece) => void;
  orientation: 'white' | 'black';
  showCoordinates: boolean;
  disabled: boolean;
  boardSize: number;
}

/** Drawn inside the board's size, so the squares share what is left of it. */
const BORDER = 2;
const STEPS = [0, 1, 2, 3, 4, 5, 6, 7];

export function BlindfoldBoard({ fen, onMove, orientation, showCoordinates, disabled, boardSize }: BlindfoldBoardProps) {
  const theme = useStore(s => s.boardTheme);
  const [from, setFrom] = useState<string | null>(null);
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);
  const size = (boardSize - 2 * BORDER) / 8;

  useEffect(() => {
    setFrom(null);
    setPromotion(null);
  }, [fen]);

  const tap = (square: string) => {
    if (disabled) return;
    if (!from) { setFrom(square); return; }
    setFrom(null);
    if (from === square) return;
    const promotes = new Chess(fen).moves({ square: from as Square, verbose: true })
      .some(move => move.to === square && move.promotion);
    if (promotes) setPromotion({ from, to: square });
    else onMove?.(from, square);
  };

  return (
    <View>
      <View style={[styles.board, { width: boardSize, height: boardSize }]}>
        {STEPS.map(row => (
          <View key={row} style={styles.row}>
            {STEPS.map(column => {
              const file = orientation === 'white' ? column : 7 - column;
              const rank = orientation === 'white' ? 8 - row : row + 1;
              const square = `${'abcdefgh'[file]}${rank}`;
              const isLight = (file + rank) % 2 === 0;
              const label = {
                color: isLight ? theme.dark : theme.light, fontSize: size * 0.2, lineHeight: size * 0.24,
              };
              return (
                <Pressable
                  key={square}
                  accessibilityLabel={square}
                  accessibilityState={{ selected: from === square }}
                  onPress={() => tap(square)}
                  style={{ width: size, height: size, backgroundColor: isLight ? theme.light : theme.dark }}
                >
                  {from === square && <View style={styles.selected} />}
                  {showCoordinates && column === 0 && <Text style={[styles.rank, label]}>{rank}</Text>}
                  {showCoordinates && row === 7 && <Text style={[styles.file, label]}>{square[0]}</Text>}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      {promotion && (
        <PromotionPicker
          color={fen.split(' ')[1] as 'w' | 'b'}
          boardSize={boardSize}
          onCancel={() => setPromotion(null)}
          onPick={piece => {
            setPromotion(null);
            onMove?.(promotion.from, promotion.to, piece);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  board: { borderWidth: BORDER, borderColor: '#000', overflow: 'hidden' },
  row: { flexDirection: 'row' },
  selected: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(255, 220, 40, 0.55)' },
  rank: { position: 'absolute', top: 0, left: 2, fontWeight: '600' },
  file: { position: 'absolute', bottom: 3, right: 5, fontWeight: '600' },
});

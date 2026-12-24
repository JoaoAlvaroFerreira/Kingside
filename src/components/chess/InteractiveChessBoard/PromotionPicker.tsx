import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useStore } from '@store';
import { PIECE_SET_SVGS } from '../boardTheme';

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
const PIECES: PromotionPiece[] = ['q', 'r', 'b', 'n'];
const NAMES = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' };

interface PromotionPickerProps {
  color: 'w' | 'b';
  boardSize: number;
  onPick: (piece: PromotionPiece) => void;
  onCancel: () => void;
}

/** Covers the board; tapping off the pieces takes the move back. */
export function PromotionPicker({ color, boardSize, onPick, onCancel }: PromotionPickerProps) {
  const pieceSet = useStore(s => s.boardTheme.pieceSet);
  const size = (boardSize / 8);
  return (
    <Pressable style={[styles.overlay, { width: boardSize, height: boardSize }]} onPress={onCancel}>
      <View style={styles.row}>
        {PIECES.map(piece => (
          <Pressable
            key={piece}
            accessibilityLabel={`Promote to ${NAMES[piece]}`}
            style={styles.choice}
            onPress={() => onPick(piece)}
          >
            <SvgXml xml={PIECE_SET_SVGS[pieceSet][`${color}${piece.toUpperCase()}`]} width={size} height={size} />
          </Pressable>
        ))}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
    elevation: 20,
  },
  row: { flexDirection: 'row', gap: 8 },
  choice: { backgroundColor: '#e0e0e0', borderRadius: 6, padding: 4 },
});

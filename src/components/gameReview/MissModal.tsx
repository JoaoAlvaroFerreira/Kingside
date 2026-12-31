import React, { useState } from 'react';
import { Modal, ScrollView, Text, TouchableOpacity, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Chess } from 'chess.js';
import { InteractiveChessBoard } from '@components/chess/InteractiveChessBoard/InteractiveChessBoard';
import { Miss } from '@services/gameReview/recentGames';
import { createStyles } from '@/theme';

const PLAYED_COLOR = 'rgba(244, 67, 54, 0.85)';
const RIGHT_COLOR = 'rgba(39, 174, 96, 0.85)';

interface MissModalProps {
  miss: Miss;
  onClose: () => void;
  onDrill: () => void;
  onReviewGame: () => void;
}

/** "1." or "1..." for the move made at this ply of a standard game. */
export const moveNumber = (ply: number) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '...' : '.'}`;

function arrow(fen: string, san: string, color: string) {
  const move = new Chess(fen).move(san);
  return { from: move.from, to: move.to, color };
}

/** What you played first; the right move on request, so there is a moment to recall it. */
export function MissModal({ miss, onClose, onDrill, onReviewGame }: MissModalProps) {
  const styles = useStyles();
  const [revealed, setRevealed] = useState(false);
  const { width, height } = useWindowDimensions();
  const { ply, played, expected } = miss.outcome;
  // The index keys positions without move counters, which chess.js needs back
  const fen = `${miss.outcome.fen} 0 1`;

  const arrows = revealed
    ? expected.map(san => arrow(fen, san, RIGHT_COLOR))
    : [arrow(fen, played, PLAYED_COLOR)];

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
        <InteractiveChessBoard
          fen={fen}
          orientation={miss.color}
          disabled
          boardSizePixels={Math.min(width - 24, height * 0.55)}
          pgnarrows={arrows}
        />
        <Text style={styles.played}>You played {moveNumber(ply)} {played}</Text>
        {revealed
          ? <Text style={styles.right}>Right move: {expected.join(' or ')}</Text>
          : <Button label="Show the right move" primary onPress={() => setRevealed(true)} />}
        {revealed && <Button label="Drill from here" primary onPress={onDrill} />}
        <Button label="Review this game with the engine" onPress={onReviewGame} />
        <Button label="Close" onPress={onClose} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function Button({ label, primary, onPress }: { label: string; primary?: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <TouchableOpacity style={[styles.button, primary && styles.primary]} onPress={onPress}>
      <Text style={[styles.buttonText, primary && styles.primaryText]}>{label}</Text>
    </TouchableOpacity>
  );
}

const useStyles = createStyles(colors => ({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 12, alignItems: 'center', gap: 10 },
  played: { color: colors.dangerText, fontSize: 18, fontWeight: '600' },
  right: { color: colors.successText, fontSize: 18, fontWeight: '600' },
  button: {
    alignSelf: 'stretch', alignItems: 'center', padding: 14,
    borderRadius: 10, backgroundColor: colors.surfaceRaised,
  },
  primary: { backgroundColor: colors.accent },
  primaryText: { color: colors.onAccent },
  buttonText: { color: colors.text, fontSize: 15, fontWeight: '600' },
}));

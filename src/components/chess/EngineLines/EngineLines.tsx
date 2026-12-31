import React, { useMemo } from 'react';
import { View, Text } from 'react-native';
import { Chess } from 'chess.js';
import { EngineEvaluation } from '@types';
import { createStyles } from '@/theme';

interface EngineLinesProps {
  evaluation: EngineEvaluation | null | undefined;
  /** Rows to hold open, so what is below does not move as results arrive. */
  lineCount: number;
}

function uciPvToSan(fen: string, uciMoves: string[], maxMoves = 6): string[] {
  const chess = new Chess(fen);
  const sanMoves: string[] = [];
  for (let i = 0; i < Math.min(uciMoves.length, maxMoves); i++) {
    try {
      const uci = uciMoves[i];
      const move = chess.move({
        from: uci.substring(0, 2),
        to: uci.substring(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      });
      if (move) sanMoves.push(move.san);
      else break;
    } catch {
      break;
    }
  }
  return sanMoves;
}

function formatScore(score: number, mate?: number): string {
  if (mate !== undefined) {
    return mate > 0 ? `M${mate}` : `M-${Math.abs(mate)}`;
  }
  const sign = score > 0 ? '+' : '';
  return `${sign}${(score / 100).toFixed(2)}`;
}

function formatMoveList(fen: string, sanMoves: string[]): string {
  const parts = fen.split(' ');
  const activeColor = parts[1];
  const fullmove = parseInt(parts[5]);

  let result = '';
  let moveNum = fullmove;
  let isWhite = activeColor === 'w';

  for (let i = 0; i < sanMoves.length; i++) {
    if (isWhite) {
      result += `${moveNum}. `;
    } else if (i === 0) {
      result += `${moveNum}... `;
    }
    result += sanMoves[i] + ' ';
    if (!isWhite) moveNum++;
    isWhite = !isWhite;
  }

  return result.trim();
}

export const EngineLines: React.FC<EngineLinesProps> = ({ evaluation, lineCount }) => {
  const styles = useStyles();
  const formattedLines = useMemo(() => {
    if (!evaluation?.lines || evaluation.lines.length === 0) return [];
    return evaluation.lines.map((line, index) => {
      const sanMoves = uciPvToSan(evaluation.fen, line.pv, 6);
      const moveText = formatMoveList(evaluation.fen, sanMoves);
      const scoreText = formatScore(line.score, line.mate);
      return { index: index + 1, scoreText, moveText };
    });
  }, [evaluation]);

  const rows = Math.max(lineCount, formattedLines.length);
  if (rows === 0) return null;

  return (
    <View style={styles.container}>
      {Array.from({ length: rows }, (_, i) => {
        const line = formattedLines[i];
        return (
          <Text key={i} style={styles.lineText} numberOfLines={1}>
            {line ? (
              <>
                <Text style={styles.scoreSpan}>{line.scoreText}</Text>
                {'  '}
                <Text style={styles.moveSpan}>{line.moveText}</Text>
              </>
            ) : ' '}
          </Text>
        );
      })}
    </View>
  );
};

const useStyles = createStyles(colors => ({
  container: {
    backgroundColor: colors.surface,
    borderRadius: 6,
    paddingVertical: 3,
    paddingHorizontal: 6,
    gap: 2,
  },
  lineText: {
    fontSize: 11,
    lineHeight: 15,
    fontFamily: 'monospace',
  },
  scoreSpan: {
    color: colors.accentText,
    fontWeight: '600',
  },
  moveSpan: {
    color: colors.textSecondary,
  },
}));

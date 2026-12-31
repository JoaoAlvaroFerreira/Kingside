/**
 * VariationSelector - Display and switch between training lines
 */

import React, { useRef, useEffect } from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { Line } from '@types';
import { LineExtractor } from '@services/training/LineExtractor';
import { Icon } from '@components/Icon';
import { createStyles, useColors } from '@/theme';

interface VariationSelectorProps {
  lines: Line[];
  currentLineIndex: number;
  onSelectLine: (index: number) => void;
  onLongPressLine?: (lineIndex: number) => void;
  lineProgress?: Record<string, number>;
  /** How many of the current line's moves have been answered; progress lags behind it. */
  currentAnswered: number;
  /** Learn mode shows the answers anyway. */
  showAll?: boolean;
  holdbackCount?: number;
  onLoadMore?: () => void;
}

export const VariationSelector: React.FC<VariationSelectorProps> = ({
  lines,
  currentLineIndex,
  onSelectLine,
  onLongPressLine,
  lineProgress = {},
  currentAnswered,
  showAll = false,
  holdbackCount = 0,
  onLoadMore,
}) => {
  const styles = useStyles();
  const colors = useColors();
  const scrollViewRef = useRef<ScrollView>(null);
  const itemOffsets = useRef<Record<number, number>>({});

  useEffect(() => {
    const y = itemOffsets.current[currentLineIndex];
    if (y !== undefined) {
      scrollViewRef.current?.scrollTo({ y: Math.max(0, y - 20), animated: true });
    }
  }, [currentLineIndex]);

  const getLinePreview = (line: Line, answered: number, maxMoves: number = 12): string => {
    const shown = showAll ? line.moves : LineExtractor.revealedMoves(line, answered);
    if (shown.length === 0) return getLineStatus(line) === 'complete' ? 'Starting over' : 'Not drilled yet';

    // From the branch point (where this line diverges from main), or the last move shown
    // when the branch is still to come
    const startPly = Math.min(line.branchPoint ?? 0, shown.length - 1);
    const displayMoves = shown.slice(startPly, startPly + maxMoves);

    // Build formatted string with move numbers
    let result = '';
    for (const move of displayMoves) {
      if (!move.isBlack) {
        result += `${move.moveNumber}.`;
      } else if (result === '') {
        result += `${move.moveNumber}...`;
      }
      result += `${move.san} `;
    }

    if (startPly > 0) result = `...${result}`;
    return result.trim();
  };

  const getLineStatus = (line: Line): 'complete' | 'in-progress' | 'pending' => {
    const progress = lineProgress[line.id] || 0;
    const userMoves = line.moves.filter(m => m.isUserMove);

    if (progress >= userMoves.length) return 'complete';
    if (progress > 0) return 'in-progress';
    return 'pending';
  };

  return (
    <View style={styles.container}>
      {holdbackCount > 0 && (
        <TouchableOpacity onPress={onLoadMore} disabled={!onLoadMore}>
          <Text style={styles.holdbackText}>+{holdbackCount} on hold{onLoadMore ? ' — tap or scroll to load' : ''}</Text>
        </TouchableOpacity>
      )}
      <ScrollView ref={scrollViewRef} style={styles.list} showsVerticalScrollIndicator={true}
        nestedScrollEnabled
        scrollEventThrottle={100}
        onScroll={({ nativeEvent: { contentOffset, layoutMeasurement, contentSize } }) => {
          if (onLoadMore && holdbackCount > 0 &&
              contentOffset.y + layoutMeasurement.height >= contentSize.height - 40) {
            onLoadMore();
          }
        }}
      >
        {lines.map((line, index) => {
          const isCurrent = index === currentLineIndex;
          const status = getLineStatus(line);

          return (
            <TouchableOpacity
              key={line.id}
              style={[
                styles.lineItem,
                isCurrent && styles.lineItemCurrent,
                status === 'complete' && styles.lineItemComplete,
              ]}
              onPress={() => onSelectLine(index)}
              onLongPress={() => onLongPressLine?.(index)}
              delayLongPress={500}
              onLayout={(e) => { itemOffsets.current[index] = e.nativeEvent.layout.y; }}
            >
              <View style={styles.lineHeader}>
                <View style={styles.lineInfo}>
                  <Text style={[styles.lineNumber, isCurrent && styles.lineNumberCurrent]}>
                    {index + 1}.
                  </Text>
                  {line.isMainLine && (
                    <View style={styles.mainLineBadge}>
                      <Text style={styles.mainLineBadgeText}>Main</Text>
                    </View>
                  )}
                  {status === 'complete' && <Icon name="check" color={colors.successText} size={14} strokeWidth={3} />}
                </View>
              </View>
              <Text
                style={[styles.linePreview, isCurrent && styles.linePreviewCurrent]}
                numberOfLines={3}
              >
                {getLinePreview(line, isCurrent ? currentAnswered : lineProgress[line.id] ?? 0)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

const useStyles = createStyles(colors => ({
  container: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 8,
    flex: 1,
  },
  holdbackText: {
    color: colors.textSecondary,
    fontSize: 11,
  },
  list: {
    flex: 1,
  },
  lineItem: {
    backgroundColor: colors.background,
    padding: 6,
    borderRadius: 8,
    marginBottom: 6,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  lineItemCurrent: {
    borderColor: colors.accent,
    backgroundColor: colors.accentTint,
  },
  lineItemComplete: {
    opacity: 0.6,
  },
  lineHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  lineInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  lineNumber: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  lineNumberCurrent: {
    color: colors.accentText,
  },
  mainLineBadge: {
    backgroundColor: colors.accent,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 6,
  },
  mainLineBadgeText: {
    color: colors.onAccent,
    fontSize: 9,
    fontWeight: '600',
  },
  linePreview: {
    color: colors.textSecondary,
    fontSize: 10,
    fontFamily: 'monospace',
  },
  linePreviewCurrent: {
    color: colors.text,
  },
}));

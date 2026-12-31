/**
 * Repertoire Match List Component
 * Scrollable list of repertoire chapters containing the current position
 */

import React from 'react';
import { Text, TouchableOpacity, FlatList } from 'react-native';
import { CollapsiblePanel } from './CollapsiblePanel';
import { ChapterFenMatch } from '@utils/extractRepertoirePositions';
import { createStyles } from '@/theme';

interface RepertoireMatchListProps {
  matches: ChapterFenMatch[];
  onSelect: (match: ChapterFenMatch) => void;
  defaultCollapsed?: boolean;
}

export function RepertoireMatchList({ matches, onSelect, defaultCollapsed }: RepertoireMatchListProps) {
  const styles = useStyles();
  return (
    <CollapsiblePanel title={`Find Position (${matches.length})`} defaultCollapsed={defaultCollapsed} shrink>
      {matches.length === 0 ? (
        <Text style={styles.empty}>No active repertoire has this position</Text>
      ) : (
        <FlatList
          style={styles.list}
          data={matches}
          keyExtractor={(match) => `${match.repertoireId}-${match.chapterId}`}
          nestedScrollEnabled
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={5}
          removeClippedSubviews
          renderItem={({ item: match }) => (
            <TouchableOpacity
              style={styles.matchItem}
              onPress={() => onSelect(match)}
              activeOpacity={0.7}
            >
              <Text style={styles.repertoireName} numberOfLines={1}>
                {match.repertoireName}
              </Text>
              <Text style={styles.chapterName} numberOfLines={1}>
                {match.chapterName}
              </Text>
            </TouchableOpacity>
          )}
        />
      )}
    </CollapsiblePanel>
  );
}

const useStyles = createStyles(colors => ({
  list: {
    flexShrink: 1,
  },
  empty: {
    color: colors.textMuted,
    fontSize: 11,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: 6,
  },
  matchItem: {
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 8,
    marginBottom: 4,
    backgroundColor: colors.surface,
  },
  repertoireName: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '500',
  },
  chapterName: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 1,
  },
}));

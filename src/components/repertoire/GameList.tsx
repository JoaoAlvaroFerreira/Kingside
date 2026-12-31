/**
 * Game List Component
 * Scrollable list of games containing current position
 */

import React from 'react';
import { View, Text, TouchableOpacity, FlatList, ActivityIndicator } from 'react-native';
import { CollapsiblePanel } from './CollapsiblePanel';
import { UserGame, MasterGame } from '@types';
import { createStyles, useColors } from '@/theme';

interface GameListProps {
  title: string;
  games: (UserGame | MasterGame)[];
  onSelect: (game: UserGame | MasterGame) => void;
  defaultCollapsed?: boolean;
  loading?: boolean;
  /** More games exist than the sample cap returned — shown as a trailing "+". */
  hasMore?: boolean;
  /**
   * Games that really reach this position, when that is larger than the list.
   *
   * A book keeps a bounded sample of games per move, so at a shallow position the list is
   * a tiny fraction of what passed through. Showing only the list length reads as "this is
   * all there is", which is wrong by orders of magnitude.
   */
  total?: number;
}

/** "50+" when the cap hid games, plain "50" when it did not. */
export function formatCount(shown: number, hasMore?: boolean): string {
  return hasMore ? `${shown}+` : `${shown}`;
}

export function GameList({
  title, games, onSelect, defaultCollapsed, loading, hasMore, total,
}: GameListProps) {
  const styles = useStyles();
  const colors = useColors();
  // A bare count reads as a total. Books answer with a bounded sample, so say so.
  const shown = formatCount(games.length, hasMore);
  const titleText = loading
    ? title
    : total && total > games.length
      ? `${title} (${shown} of ${total.toLocaleString()})`
      : `${title} (${shown})`;

  return (
    <CollapsiblePanel title={titleText} defaultCollapsed={defaultCollapsed} shrink>
      {loading ? (
        <ActivityIndicator size="small" color={colors.accentText} style={styles.spinner} />
      ) : games.length === 0 ? (
        <Text style={styles.empty}>No games at this position</Text>
      ) : (
        <FlatList
          style={styles.list}
          data={games}
          keyExtractor={(game) => game.id}
          nestedScrollEnabled
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={5}
          removeClippedSubviews
          renderItem={({ item: game }) => (
            <TouchableOpacity
              style={styles.gameItem}
              onPress={() => onSelect(game)}
              activeOpacity={0.7}
            >
              <View style={styles.gameHeader}>
                <Text style={styles.players} numberOfLines={1}>
                  {game.white} vs {game.black}
                </Text>
                <Text style={[
                  styles.result,
                  game.result === '1-0' && styles.whiteWin,
                  game.result === '0-1' && styles.blackWin,
                  game.result === '1/2-1/2' && styles.draw,
                ]}>
                  {game.result}
                </Text>
              </View>
              <Text style={styles.meta}>
                {game.event ? `${game.event} • ` : ''}{game.date || 'Unknown date'}
              </Text>
              {game.eco && (
                <Text style={styles.eco}>{game.eco}</Text>
              )}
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
  spinner: {
    paddingVertical: 10,
  },
  empty: {
    color: colors.textMuted,
    fontSize: 11,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: 6,
  },
  gameItem: {
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 8,
    marginBottom: 4,
    backgroundColor: colors.surface,
  },
  gameHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  players: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '500',
    flex: 1,
  },
  result: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 6,
  },
  whiteWin: {
    color: colors.successText,
  },
  blackWin: {
    color: colors.dangerText,
  },
  draw: {
    color: colors.warningText,
  },
  meta: {
    color: colors.textMuted,
    fontSize: 11,
    marginBottom: 1,
  },
  eco: {
    color: colors.textMuted,
    fontSize: 10,
  },
}));

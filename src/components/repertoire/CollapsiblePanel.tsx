/**
 * Collapsible Panel Component
 * Wrapper for collapsible sections in repertoire UI
 */

import React, { useState } from 'react';
import { View, Text, TouchableOpacity, useWindowDimensions } from 'react-native';
import { Icon } from '@components/Icon';
import { createStyles, useColors } from '@/theme';

interface CollapsiblePanelProps {
  title: string;
  defaultCollapsed?: boolean;
  /** Shrink to a bounded parent, so a list inside can use all of its height and scroll. */
  shrink?: boolean;
  children: React.ReactNode;
}

export function CollapsiblePanel({ title, defaultCollapsed, shrink, children }: CollapsiblePanelProps) {
  const styles = useStyles();
  const colors = useColors();
  const { width } = useWindowDimensions();
  const isPhone = width < 700;

  const [collapsed, setCollapsed] = useState(defaultCollapsed ?? isPhone);

  return (
    <View style={[styles.panel, shrink && styles.shrink]}>
      <TouchableOpacity
        style={styles.header}
        onPress={() => setCollapsed(!collapsed)}
        activeOpacity={0.7}
      >
        <Text style={styles.title}>{title}</Text>
        <Icon name={collapsed ? 'next' : 'down'} color={colors.textMuted} size={16} />
      </TouchableOpacity>
      {!collapsed && <View style={[styles.content, shrink && styles.shrink]}>{children}</View>}
    </View>
  );
}

const useStyles = createStyles(colors => ({
  panel: {
    backgroundColor: colors.surfaceRaised,
    borderRadius: 8,
    marginBottom: 4,
    overflow: 'hidden',
  },
  shrink: {
    flexShrink: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 8,
    backgroundColor: colors.surface,
  },
  title: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
    marginRight: 6,
  },
  content: {
    padding: 4,
  },
}));

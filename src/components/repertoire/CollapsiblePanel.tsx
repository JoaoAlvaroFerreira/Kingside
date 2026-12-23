/**
 * Collapsible Panel Component
 * Wrapper for collapsible sections in repertoire UI
 */

import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, useWindowDimensions } from 'react-native';

interface CollapsiblePanelProps {
  title: string;
  defaultCollapsed?: boolean;
  /** Shrink to a bounded parent, so a list inside can use all of its height and scroll. */
  shrink?: boolean;
  children: React.ReactNode;
}

export function CollapsiblePanel({ title, defaultCollapsed, shrink, children }: CollapsiblePanelProps) {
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
        <Text style={styles.chevron}>{collapsed ? '▶' : '▼'}</Text>
      </TouchableOpacity>
      {!collapsed && <View style={[styles.content, shrink && styles.shrink]}>{children}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: '#3a3a3a',
    borderRadius: 4,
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
    backgroundColor: '#2c2c2c',
  },
  title: {
    color: '#e0e0e0',
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
    marginRight: 6,
  },
  chevron: {
    color: '#888',
    fontSize: 11,
  },
  content: {
    padding: 4,
  },
});

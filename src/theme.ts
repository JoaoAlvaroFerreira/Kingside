import { StyleSheet, useColorScheme } from 'react-native';
import { useStore } from '@store';

export type ThemeMode = 'system' | 'light' | 'dark';

const dark = {
  /** Behind everything. The ink of the icon. */
  background: '#14161c',
  /** Cards, headers, panels. */
  surface: '#1f222a',
  /** Fields and rows that sit on a surface. */
  surfaceRaised: '#2a2e38',
  /** Neutral buttons, tracks of switches that are off. */
  control: '#3a3f4b',
  border: '#363b47',

  text: '#f2f0ea',
  textSecondary: '#b4b8c2',
  textMuted: '#8b909c',

  /** The gold of the icon: fills, outlines and marks, never text. */
  accent: '#f2b544',
  /** The accent where it has to be read as text. */
  accentText: '#f2b544',
  /** Text and icons on top of the accent: white is unreadable there. */
  onAccent: '#17191f',
  /** A quieter accent fill, for `text` on top. */
  accentMuted: '#6b4e1b',
  /** Behind a selected row. */
  accentTint: '#352d1e',

  /** Fills dark enough for `onFill`, the same white in both themes. */
  success: '#2e7d32',
  danger: '#c62828',
  warning: '#b45309',
  info: '#1f6fbf',
  violet: '#6a45b8',
  onFill: '#ffffff',

  successText: '#81c784',
  dangerText: '#ff8a80',
  warningText: '#ffb74d',
  /** A move that left the repertoire. */
  deviationText: '#ce93d8',
  dangerTint: '#3a1f21',
  successTint: '#20332a',

  backdrop: 'rgba(0, 0, 0, 0.65)',
};

export type Colors = typeof dark;

const light: Colors = {
  background: '#f5f2eb',
  surface: '#ffffff',
  surfaceRaised: '#f0ece2',
  control: '#e2dccf',
  border: '#d9d2c3',

  text: '#1d1f26',
  textSecondary: '#535762',
  textMuted: '#6d717c',

  accent: '#f2b544',
  accentText: '#875700',
  onAccent: '#17191f',
  accentMuted: '#f6dca4',
  accentTint: '#fbf0d6',

  success: '#2e7d32',
  danger: '#c62828',
  warning: '#b45309',
  info: '#1f6fbf',
  violet: '#6a45b8',
  onFill: '#ffffff',

  successText: '#2a7030',
  dangerText: '#b3261e',
  warningText: '#96500a',
  /** A move that left the repertoire. */
  deviationText: '#7b1fa2',
  dangerTint: '#fbe4e1',
  successTint: '#e1f0e2',

  backdrop: 'rgba(20, 22, 28, 0.45)',
};

export const palettes = { light, dark };

export function useIsDark(): boolean {
  const mode = useStore(s => s.themeMode);
  const system = useColorScheme();
  return mode === 'system' ? system !== 'light' : mode === 'dark';
}

/** The colours of the current theme. A new colour goes into both palettes, never into a screen. */
export function useColors(): Colors {
  return useIsDark() ? dark : light;
}

/** `StyleSheet.create` for styles that follow the theme: gives a hook to call in the component. */
export function createStyles<T extends StyleSheet.NamedStyles<T>>(
  build: (colors: Colors) => T & StyleSheet.NamedStyles<any>
): () => T {
  const made = new Map<Colors, T>();
  return () => {
    const colors = useColors();
    let styles = made.get(colors);
    if (!styles) {
      styles = StyleSheet.create(build(colors)) as T;
      made.set(colors, styles);
    }
    return styles;
  };
}

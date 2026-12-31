import {
  BOARD_COLOR_PRESETS,
  DEFAULT_BOARD_THEME,
  isHexColor,
  PIECE_SETS,
  PIECE_SET_SVGS,
  sanitizeBoardTheme,
} from '../boardTheme';

const KEYS = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];

describe('piece sets', () => {
  it.each(PIECE_SETS.map(s => s.id))('%s has all twelve pieces as self-contained SVG', id => {
    for (const key of KEYS) {
      const xml = PIECE_SET_SVGS[id][key];
      expect(xml.startsWith('<svg')).toBe(true);
      expect(xml.endsWith('</svg>')).toBe(true);
      expect(xml).toMatch(/viewBox="/);
      expect(xml).not.toMatch(/<style|<script|<image|xlink:href|https?:\/\/(?!www\.w3\.org)/);
    }
  });

  it('only lists licences that can ship inside a GPLv3 app', () => {
    for (const set of PIECE_SETS) {
      expect(set.licence).not.toMatch(/NC|NonCommercial|freeware/i);
    }
  });
});

describe('board colours', () => {
  it('presets have different labels, which name no other site', () => {
    const labels = BOARD_COLOR_PRESETS.map(preset => preset.label);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels.join()).not.toMatch(/lichess|chess\.com/i);
  });

  it('presets are valid hex colours', () => {
    for (const preset of BOARD_COLOR_PRESETS) {
      expect(isHexColor(preset.light)).toBe(true);
      expect(isHexColor(preset.dark)).toBe(true);
    }
  });

  it('accepts #rgb and #rrggbb only', () => {
    expect(isHexColor('#abc')).toBe(true);
    expect(isHexColor('#A1b2C3')).toBe(true);
    expect(isHexColor('#abcd')).toBe(false);
    expect(isHexColor('abcdef')).toBe(false);
    expect(isHexColor('red')).toBe(false);
  });
});

describe('sanitizeBoardTheme', () => {
  it('falls back per field for missing or unrecognised stored values', () => {
    expect(sanitizeBoardTheme(null)).toEqual(DEFAULT_BOARD_THEME);
    expect(sanitizeBoardTheme({ pieceSet: 'gone' as never, light: 'nope', dark: '#112233' })).toEqual({
      ...DEFAULT_BOARD_THEME,
      dark: '#112233',
    });
  });

  it('keeps a valid stored theme', () => {
    const theme = { pieceSet: 'merida' as const, light: '#eeeed2', dark: '#769656' };
    expect(sanitizeBoardTheme(theme)).toEqual(theme);
  });
});

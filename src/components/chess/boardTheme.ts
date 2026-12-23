import { PIECE_SVGS } from './InteractiveChessBoard/pieceAssets';
import { EXTRA_PIECE_SVGS } from './InteractiveChessBoard/extraPieceSets';

export type PieceSetId = 'cburnett' | 'merida' | 'chessnut' | 'mpchess';

export interface BoardTheme {
  pieceSet: PieceSetId;
  light: string;
  dark: string;
}

export interface PieceSetInfo {
  id: PieceSetId;
  label: string;
  credit: string;
  licence: string;
  url: string;
}

const LILA_PIECES = 'https://github.com/lichess-org/lila/tree/master/public/piece/';

/** Only licences compatible with the app's GPLv3: the NonCommercial sets are deliberately absent. */
export const PIECE_SETS: PieceSetInfo[] = [
  { id: 'cburnett', label: 'Classic', credit: 'cburnett chess pieces, by Colin M.L. Burnett', licence: 'GPL v2 or later', url: LILA_PIECES + 'cburnett' },
  { id: 'merida', label: 'Merida', credit: 'Merida chess pieces, by Armando Hernandez Marroquin', licence: 'GPL v2 or later', url: LILA_PIECES + 'merida' },
  { id: 'chessnut', label: 'Chessnut', credit: 'Chessnut chess pieces, by Alexis Luengas', licence: 'Apache 2.0', url: LILA_PIECES + 'chessnut' },
  { id: 'mpchess', label: 'MP Chess', credit: 'MPChess chess pieces, by Maxime Chupin', licence: 'GPL v3 or later', url: LILA_PIECES + 'mpchess' },
];

export const PIECE_SET_SVGS: Record<PieceSetId, Record<string, string>> = {
  cburnett: PIECE_SVGS,
  ...EXTRA_PIECE_SVGS,
} as Record<PieceSetId, Record<string, string>>;

export interface BoardColors {
  id: string;
  label: string;
  light: string;
  dark: string;
}

/** Common looks from Lichess and chess.com. Colours only: neither site's piece art is reusable. */
export const BOARD_COLOR_PRESETS: BoardColors[] = [
  { id: 'lichess-brown', label: 'Lichess brown', light: '#f0d9b5', dark: '#b58863' },
  { id: 'lichess-blue', label: 'Lichess blue', light: '#dee3e6', dark: '#8ca2ad' },
  { id: 'lichess-green', label: 'Lichess green', light: '#ffffdd', dark: '#86a666' },
  { id: 'lichess-purple', label: 'Lichess purple', light: '#9f90b0', dark: '#7d4a8d' },
  { id: 'chesscom-green', label: 'Chess.com green', light: '#eeeed2', dark: '#769656' },
  { id: 'chesscom-brown', label: 'Chess.com brown', light: '#edd6b0', dark: '#b88762' },
  { id: 'chesscom-blue', label: 'Chess.com blue', light: '#eaf0f6', dark: '#7b9bb7' },
  { id: 'slate', label: 'Slate', light: '#c9ced6', dark: '#59616f' },
];

export const DEFAULT_BOARD_THEME: BoardTheme = {
  pieceSet: 'cburnett',
  light: BOARD_COLOR_PRESETS[0].light,
  dark: BOARD_COLOR_PRESETS[0].dark,
};

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export const isHexColor = (value: string): boolean => HEX.test(value.trim());

/** What a stored value becomes: anything unrecognised falls back to the default for that field. */
export function sanitizeBoardTheme(stored: Partial<BoardTheme> | null | undefined): BoardTheme {
  const pieceSet = PIECE_SETS.some(s => s.id === stored?.pieceSet)
    ? (stored!.pieceSet as PieceSetId)
    : DEFAULT_BOARD_THEME.pieceSet;
  return {
    pieceSet,
    light: stored?.light && isHexColor(stored.light) ? stored.light.trim() : DEFAULT_BOARD_THEME.light,
    dark: stored?.dark && isHexColor(stored.dark) ? stored.dark.trim() : DEFAULT_BOARD_THEME.dark,
  };
}

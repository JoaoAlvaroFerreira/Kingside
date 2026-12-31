import type { RepertoireColor } from '@types';

/** Fixed, so the starter repertoires can be told from the user's own. */
export const STARTER_IDS: Record<RepertoireColor, string> = {
  white: 'chessfolio-starter-white',
  black: 'chessfolio-starter-black',
};

export const isStarterRepertoire = ({ id }: { id: string }): boolean =>
  Object.values(STARTER_IDS).includes(id);

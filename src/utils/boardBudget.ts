const BOARD_MARGIN = 12;
const SIDE_PANEL_WIDTH = 340;
/** On a narrow container the panel gives way too, rather than squeezing only the board. */
const SIDE_PANEL_MAX_SHARE = 0.4;

/** The largest board that fits a container while leaving room for a panel beside it. */
export function boardBudget(width: number, height: number): number {
  const sidePanel = Math.min(SIDE_PANEL_WIDTH, width * SIDE_PANEL_MAX_SHARE);
  return Math.floor(Math.min(height - BOARD_MARGIN, width - sidePanel));
}

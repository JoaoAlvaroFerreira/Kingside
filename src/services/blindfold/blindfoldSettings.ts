export interface BlindfoldSettings {
  /** Say the moves aloud, not only write them. */
  speakMoves: boolean;
  showMoves: boolean;
  /** Listening only: read the author's comments between the moves. */
  readComments: boolean;
  /** Listening only: time to picture each move. */
  pauseMs: number;
}

export const DEFAULT_BLINDFOLD: BlindfoldSettings = {
  speakMoves: true, showMoves: false, readComments: true, pauseMs: 1000,
};

export const LISTEN_PAUSES = [
  { label: 'Short', pauseMs: 300 },
  { label: 'Normal', pauseMs: 1000 },
  { label: 'Long', pauseMs: 2500 },
];

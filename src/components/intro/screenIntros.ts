/** What each feature screen says about itself the first time it is opened, keyed by route. */
export const SCREEN_INTROS = {
  Analysis: {
    title: 'Analysis Board',
    points: [
      'Play moves to explore a position. Variations are kept in the move list; long-press a move to promote or delete it.',
      'The tabs show your games, master games and which of your repertoire chapters reach this position.',
      'Arrows on the board show what gets played from here, according to the open tab.',
      'The ⚙️ button turns on the engine, which starts off, and chooses what the screen shows.',
    ],
  },
  Repertoire: {
    title: 'Repertoire',
    points: [
      'Import your openings from a PGN file, pasted text or a Lichess study.',
      'The import is split into chapters, which you can check and rename before saving.',
      'Tap a repertoire to see its chapters, then a chapter to study it.',
    ],
  },
  Training: {
    title: 'Training',
    points: [
      'Pick a colour and a repertoire. Choose chapters, or leave them all unticked to drill everything.',
      'Choose which lines to drill, in what order, and how much help you want.',
      'Play your moves on the board. Lines you struggle with come back sooner.',
      'During a session, Alternatives drills your answers to your opponent’s other replies.',
    ],
  },
  PrepareAgainst: {
    title: 'Prepare Against',
    points: [
      'Add an opponent by their Chess.com or Lichess username to download and index their games.',
      'You can also add their over-the-board games from a PGN file.',
      'Prepare as White or Black to see, move by move, what they play, next to your own repertoire.',
    ],
  },
  Games: {
    title: 'Game List',
    points: [
      'Your own games and master games, kept in separate tabs.',
      'Import them from a PGN file, pasted text or Lichess.',
      'Tap a game to replay it on the analysis board.',
    ],
  },
  GameReviewDashboard: {
    title: 'Game Review',
    points: [
      'Pick one of your games and the colour you played.',
      'The review marks where you left your repertoire and, with the engine, your inaccuracies and mistakes.',
      'Step through the key moves or follow the evaluation graph.',
    ],
  },
} satisfies Record<string, { title: string; points: string[] }>;

export type IntroId = keyof typeof SCREEN_INTROS;

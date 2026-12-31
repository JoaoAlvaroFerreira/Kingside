/** What each feature screen says about itself the first time it is opened, keyed by route. */
export const SCREEN_INTROS = {
  Analysis: {
    title: 'Analysis Board',
    points: [
      'Play moves to explore a position. Variations are kept in the move list; long-press a move to promote or delete it, or to add its line to My Games.',
      'The tabs show your games, master games and which chapters of your active repertoires reach this position.',
      'Arrows on the board show what gets played from here, according to the open tab.',
      'The settings button turns on the engine, which starts off, and chooses what the screen shows.',
    ],
  },
  Repertoire: {
    title: 'Repertoire',
    points: [
      'It comes with a Starter Repertoire for each colour. Keep them, switch them off or delete them.',
      'Import your openings from a PGN file, pasted text or a Lichess study.',
      'The import is split into chapters, which you can check and rename before saving.',
      'Tap a repertoire to see its chapters, then a chapter to study it.',
      'An open repertoire can also be exported as a PGN file, comments and arrows included.',
    ],
  },
  Training: {
    title: 'Training',
    points: [
      'Pick a colour and a repertoire. Choose chapters, or leave them all unticked to drill everything.',
      'Choose which lines to drill, in what order, and how much help you want. New lines carries on where you left off.',
      'Play your moves on the board. Lines you struggle with come back sooner.',
      'With Blindfold the pieces are hidden and moves are read to you; tap two squares or say yours. Listen only reads the lines aloud.',
      'During a session, Alternatives drills your answers to your opponent’s other replies.',
    ],
  },
  PrepareAgainst: {
    title: 'Prepare Against',
    points: [
      'Add an opponent by their Chess.com or Lichess username to download and index their games.',
      'You can also add their over-the-board games from a PGN file.',
      'Summary shows their main openings as White, and as Black against 1.e4 and 1.d4.',
      'Prepare as White or Black to see, move by move, what they play, next to your own repertoire.',
    ],
  },
  Play: {
    title: 'Play Computer',
    points: [
      'Play against Maia, a computer trained to move like a person of a chosen rating, mistakes included.',
      'Pick its rating in Settings › Engine. It can also follow your master games through the opening.',
      'Turn on Blindfold to play with the pieces hidden. Show them when you need to, leave the microphone on to say your moves, or have the whole game repeated to you.',
      'A finished game can be added to My Games.',
      'To try another move, step back and play it.',
      'To start from any position, open the gear menu or long-press a move on the Analysis Board or in a repertoire chapter, or use ••• while training.',
    ],
  },
  Games: {
    title: 'Game List',
    points: [
      'Your own games and master games, kept in separate tabs.',
      'Import them from a PGN file, pasted text or Lichess, or add your own from the Analysis Board and Play Computer.',
      'Update adds what you have played online since the last time.',
      'Tap a game to replay it on the analysis board.',
    ],
  },
  GameReviewDashboard: {
    title: 'Game Review',
    points: [
      'Enter your Lichess or Chess.com username and tap Update to see how many book moves you played in your latest games, and your personal bests.',
      'A prepared move you forgot makes its lines due for training. A due line you played to the end counts as drilled.',
      'Open any game for an engine review of your inaccuracies and mistakes.',
      'Step through the key moves or follow the evaluation graph.',
    ],
  },
} satisfies Record<string, { title: string; points: string[] }>;

export type IntroId = keyof typeof SCREEN_INTROS;

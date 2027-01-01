/**
 * Root Zustand Store
 */

import { create } from 'zustand';
import {
  Repertoire,
  UserGame,
  MasterGame,
  LineStats,
  TrainingSession,
  ReviewSettings,
  GameReviewStatus,
  GameReviewSession,
  RepertoireColor,
  AllScreenSettings,
  ScreenKey,
  ScreenSettings,
  AnalysisProgress,
  isRepertoireActive,
} from '@types';
import { SettingsService } from '@services/settings/SettingsService';
import { Tier } from '@services/tiers/tiers';
import { ScreenSettingsService } from '@services/settings/ScreenSettingsService';
import { GameReviewService } from '@services/gameReview/GameReviewService';
import { EngineAnalyzer } from '@services/engine/EngineAnalyzer';
import { stockfishBridge } from '@services/engine/StockfishBridge';
import { ComputerSettings, DEFAULT_COMPUTER } from '@services/play/computerSettings';
import { DEFAULT_VOICE, VoiceSettings } from '@services/speech/voiceSettings';
import { BlindfoldSettings, DEFAULT_BLINDFOLD } from '@services/blindfold/blindfoldSettings';
import type { ThemeMode } from '@/theme';
import { BoardTheme, DEFAULT_BOARD_THEME, sanitizeBoardTheme } from '@components/chess/boardTheme';
import { DatabaseService, DatabaseOpenError, SaveProgress } from '@services/database/DatabaseService';
import { MigrationService } from '@services/database/MigrationService';
import { installStarterRepertoires } from '@services/starter/starterRepertoires';
import { loadRecentGames, PlayerAccounts } from '@services/gameReview/recentGames';
import type { BookMoveRecords } from '@services/gameReview/highlights';
import { DEFAULT_REMINDER, ReminderSettings } from '@services/reminders/reminderSettings';

/** Until Play Billing can sell Pro, nobody is held back in a released app. */
const RELEASE_TIER: Tier = 'pro';

interface AppState {
  // Data
  repertoires: Repertoire[];
  userGamesCount: number;       // Count of user games (stored in SQLite)
  masterGamesCount: number;     // Count of master games (stored in SQLite)
  lineStats: LineStats[];      // Training line statistics
  currentTrainingSession: TrainingSession | null;
  reviewSettings: ReviewSettings;
  screenSettings: AllScreenSettings;
  gameReviewStatuses: GameReviewStatus[];
  /** The player's online accounts, and what the last update of their games found. */
  playerAccounts: PlayerAccounts;
  recentGames: UserGame[];
  bookMoveRecords: BookMoveRecords;
  /** An update is running, whichever screen started it. */
  updatingGames: boolean;
  /** Screens whose first-time introduction has been dismissed. */
  seenIntros: string[];
  markIntroSeen: (id: string) => Promise<void>;
  resetIntros: () => Promise<void>;
  boardTheme: BoardTheme;
  themeMode: ThemeMode;
  setBoardTheme: (theme: BoardTheme) => Promise<void>;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  computerOpponent: ComputerSettings;
  saveComputerOpponent: (settings: ComputerSettings) => Promise<void>;
  /** The player's name in games saved in the app; empty means the default. */
  userName: string;
  saveUserName: (userName: string) => Promise<void>;
  voice: VoiceSettings;
  saveVoice: (settings: VoiceSettings) => Promise<void>;
  blindfold: BlindfoldSettings;
  saveBlindfold: (changes: Partial<BlindfoldSettings>) => Promise<void>;
  lineSoundMuted: boolean;
  setLineSoundMuted: (muted: boolean) => Promise<void>;
  trainingReminder: ReminderSettings;
  saveTrainingReminder: (reminder: ReminderSettings) => Promise<void>;
  tier: Tier;
  /** Debug builds only: switches between tiers to try the limits. */
  setDevTier: (tier: Tier) => Promise<void>;
  currentReviewSession: GameReviewSession | null;
  isLoading: boolean;
  initStatus: string | null;   // Human-readable progress text shown on the startup loading screen
  dbError: boolean;
  isAnalyzing: boolean;
  analysisProgress: AnalysisProgress | null;

  // Actions
  initialize: () => Promise<void>;
  resetDatabase: () => Promise<void>;
  reloadDatabase: () => Promise<void>;

  // Repertoire actions
  addRepertoire: (r: Repertoire, onProgress?: SaveProgress) => Promise<void>;
  updateRepertoire: (r: Repertoire, onProgress?: SaveProgress) => Promise<void>;
  updateRepertoireMetadata: (r: Repertoire) => Promise<void>;  // renames etc. — skips re-indexing
  deleteRepertoire: (id: string) => Promise<void>;

  // Game actions (use database, not in-memory arrays)
  addUserGames: (games: UserGame[], onProgress?: SaveProgress) => Promise<void>;
  deleteUserGame: (id: string) => Promise<void>;
  deleteAllUserGames: () => Promise<void>;
  getUserGameById: (id: string) => Promise<UserGame | null>;
  refreshUserGamesCount: () => Promise<void>;
  addMasterGames: (games: MasterGame[], onProgress?: SaveProgress) => Promise<void>;
  deleteMasterGame: (id: string) => Promise<void>;
  deleteAllMasterGames: () => Promise<void>;
  getMasterGameById: (id: string) => Promise<MasterGame | null>;
  refreshMasterGamesCount: () => Promise<void>;

  // Training actions
  loadLineStats: () => Promise<void>;
  saveLineStats: (stats: LineStats[]) => Promise<void>;
  updateLineStats: (stat: LineStats) => Promise<void>;
  removeLineStats: (lineId: string) => Promise<void>;
  setTrainingSession: (session: TrainingSession | null) => void;
  getDueLineStats: (repertoireId: string, chapterId?: string) => LineStats[];

  // Game Review actions
  loadReviewSettings: () => Promise<void>;
  saveReviewSettings: (settings: Partial<ReviewSettings>) => Promise<void>;
  startGameReview: (gameId: string, userColor: RepertoireColor) => Promise<void>;
  advanceReviewMove: (direction: 'next' | 'prev' | 'nextKey' | 'prevKey') => void;
  completeGameReview: () => Promise<void>;
  setReviewSession: (session: GameReviewSession | null) => void;
  getUnreviewedGames: () => Promise<UserGame[]>;

  // Screen Settings actions
  loadScreenSettings: () => Promise<void>;
  updateScreenSettings: (screenKey: ScreenKey, settings: Partial<ScreenSettings>) => Promise<void>;
}

export const useStore = create<AppState>((set, get) => ({
  repertoires: [],
  userGamesCount: 0,
  masterGamesCount: 0,
  lineStats: [],
  currentTrainingSession: null,
  reviewSettings: SettingsService.getDefaults(),
  screenSettings: ScreenSettingsService.getDefaults(),
  gameReviewStatuses: [],
  playerAccounts: {},
  recentGames: [],
  bookMoveRecords: {},
  updatingGames: false,
  seenIntros: [],
  boardTheme: DEFAULT_BOARD_THEME,
  themeMode: 'system',
  computerOpponent: DEFAULT_COMPUTER,
  userName: '',
  voice: DEFAULT_VOICE,
  blindfold: DEFAULT_BLINDFOLD,
  lineSoundMuted: false,
  trainingReminder: DEFAULT_REMINDER,
  tier: RELEASE_TIER,
  currentReviewSession: null,
  isLoading: true,
  initStatus: null,
  dbError: false,
  isAnalyzing: false,
  analysisProgress: null,

  initialize: async () => {
    console.log('Store: Initializing...');
    const onProgress = (msg: string) => set({ initStatus: msg });

    try {
      // Initialize database first
      await DatabaseService.initialize(onProgress);

      // Migrate existing AsyncStorage data to SQLite if needed
      await MigrationService.migrateIfNeeded(onProgress);

      onProgress('Loading your data…');
      const [savedRepertoires, userGamesCount, masterGamesCount, lineStats, storedReviewSettings, screenSettings, gameReviewStatuses, storedIntros, devTier, lineSoundMuted, trainingReminder, storedBoardTheme, computerOpponent, voice, blindfold, userName, themeMode] = await Promise.all([
        DatabaseService.getAllRepertoires(),
        DatabaseService.getUserGamesCount(),
        DatabaseService.getMasterGamesCount(),
        DatabaseService.getAllLineStats(),
        DatabaseService.getSetting<ReviewSettings>('reviewSettings'),
        ScreenSettingsService.loadSettings(),
        DatabaseService.getAllGameReviewStatuses(),
        DatabaseService.getSetting<string[]>('seenIntros'),
        DatabaseService.getSetting<Tier>('devTier'),
        DatabaseService.getSetting<boolean>('lineSoundMuted'),
        DatabaseService.getSetting<ReminderSettings>('trainingReminder'),
        DatabaseService.getSetting<Partial<BoardTheme>>('boardTheme'),
        DatabaseService.getSetting<ComputerSettings>('computerOpponent'),
        DatabaseService.getSetting<VoiceSettings>('voice'),
        DatabaseService.getSetting<BlindfoldSettings>('blindfold'),
        DatabaseService.getSetting<string>('userName'),
        DatabaseService.getSetting<ThemeMode>('themeMode'),
      ]);

      const repertoires = [...savedRepertoires, ...await installStarterRepertoires(savedRepertoires)];

      const defaults = SettingsService.getDefaults();
      const reviewSettings: ReviewSettings = storedReviewSettings
        ? {
            ...defaults,
            ...storedReviewSettings,
            engine: { ...defaults.engine, ...storedReviewSettings.engine },
            training: { ...defaults.training, ...storedReviewSettings.training },
          }
        : defaults;

      console.log('Store: Loaded data:', {
        repertoires: repertoires.length,
        userGamesCount,
        masterGamesCount,
        lineStats: lineStats.length,
        gameReviewStatuses: gameReviewStatuses.length,
      });
      set({ repertoires, userGamesCount, masterGamesCount, lineStats, reviewSettings, screenSettings, gameReviewStatuses, seenIntros: storedIntros ?? [], lineSoundMuted: lineSoundMuted ?? false, boardTheme: sanitizeBoardTheme(storedBoardTheme), computerOpponent: computerOpponent ?? DEFAULT_COMPUTER, userName: userName ?? '', themeMode: themeMode ?? 'system', voice: voice ?? DEFAULT_VOICE, blindfold: { ...DEFAULT_BLINDFOLD, ...blindfold }, trainingReminder: trainingReminder ?? DEFAULT_REMINDER, tier: __DEV__ ? devTier ?? 'free' : RELEASE_TIER, isLoading: false, initStatus: null });

      set(await loadRecentGames());

      // Index any repertoires missing position rows — only after the app is usable, since
      // it shares the SQLite connection with the load above and would otherwise stall startup.
      void DatabaseService.backfillRepertoirePositionsIfNeeded();
    } catch (error) {
      console.error('Store: Initialization failed:', error);
      if (error instanceof DatabaseOpenError) {
        set({ isLoading: false, dbError: true, initStatus: null });
      } else {
        // Non-fatal schema/migration error — still let the app start
        set({ isLoading: false, initStatus: null });
      }
    }
  },

  setDevTier: async (tier) => {
    set({ tier });
    await DatabaseService.saveSetting('devTier', tier);
  },

  setThemeMode: async (themeMode) => {
    set({ themeMode });
    await DatabaseService.saveSetting('themeMode', themeMode);
  },

  setBoardTheme: async (boardTheme) => {
    set({ boardTheme });
    await DatabaseService.saveSetting('boardTheme', boardTheme);
  },

  saveVoice: async (voice) => {
    set({ voice });
    await DatabaseService.saveSetting('voice', voice);
  },

  saveBlindfold: async (changes) => {
    const blindfold = { ...get().blindfold, ...changes };
    set({ blindfold });
    await DatabaseService.saveSetting('blindfold', blindfold);
  },

  saveComputerOpponent: async (computerOpponent) => {
    set({ computerOpponent });
    await DatabaseService.saveSetting('computerOpponent', computerOpponent);
  },

  saveUserName: async (userName) => {
    set({ userName });
    await DatabaseService.saveSetting('userName', userName);
  },

  setLineSoundMuted: async (lineSoundMuted) => {
    set({ lineSoundMuted });
    await DatabaseService.saveSetting('lineSoundMuted', lineSoundMuted);
  },

  saveTrainingReminder: async (trainingReminder) => {
    set({ trainingReminder });
    await DatabaseService.saveSetting('trainingReminder', trainingReminder);
  },

  markIntroSeen: async (id) => {
    const seenIntros = [...get().seenIntros, id];
    set({ seenIntros });
    await DatabaseService.saveSetting('seenIntros', seenIntros);
  },

  resetIntros: async () => {
    set({ seenIntros: [] });
    await DatabaseService.saveSetting('seenIntros', []);
  },

  resetDatabase: async () => {
    await DatabaseService.deleteDatabase();
    set({ dbError: false, isLoading: true });
    // Re-run full initialization against the now-empty database
    const { initialize } = get();
    await initialize();
  },

  // Re-read everything from a database file that changed underneath us, as
  // happens after a backup is restored. initialize() is safe to re-run.
  reloadDatabase: async () => {
    set({ dbError: false, isLoading: true });
    const { initialize } = get();
    await initialize();
  },

  addRepertoire: async (repertoire, onProgress) => {
    console.log('Store: Adding repertoire:', repertoire.name);
    const repertoires = [...get().repertoires, repertoire];
    console.log('Store: Total repertoires:', repertoires.length);
    await DatabaseService.addRepertoire(repertoire, onProgress);
    set({ repertoires });
    console.log('Store: Repertoire added and saved');
  },

  updateRepertoire: async (updatedRepertoire, onProgress) => {
    console.log('Store: Updating repertoire:', updatedRepertoire.name);
    const repertoires = get().repertoires.map(r =>
      r.id === updatedRepertoire.id ? updatedRepertoire : r
    );
    await DatabaseService.updateRepertoire(updatedRepertoire, onProgress);
    set({ repertoires });
    console.log('Store: Repertoire updated and saved');
  },

  updateRepertoireMetadata: async (updatedRepertoire) => {
    const repertoires = get().repertoires.map(r =>
      r.id === updatedRepertoire.id ? updatedRepertoire : r
    );
    await DatabaseService.updateRepertoireMetadata(updatedRepertoire);
    set({ repertoires });
  },

  deleteRepertoire: async (id) => {
    console.log('Store: Deleting repertoire:', id);
    const currentRepertoires = get().repertoires;
    const repertoireToDelete = currentRepertoires.find(r => r.id === id);

    if (!repertoireToDelete) {
      console.log('Store: Repertoire not found:', id);
      return;
    }

    console.log('Store: Found repertoire to delete:', repertoireToDelete.name);
    const repertoires = currentRepertoires.filter(r => r.id !== id);
    console.log('Store: Repertoires after filter:', repertoires.length, 'was:', currentRepertoires.length);

    // The repertoire, its position index and its line stats all go in one transaction.
    await DatabaseService.deleteRepertoire(id);

    const lineStats = get().lineStats.filter(stat => stat.repertoireId !== id);
    set({ repertoires, lineStats });
    console.log('Store: Repertoire deleted successfully');
  },

  addUserGames: async (newGames, onProgress) => {
    console.log('Store: Adding user games:', newGames.length);
    await DatabaseService.addUserGames(newGames, onProgress);
    const userGamesCount = await DatabaseService.getUserGamesCount();
    set({ userGamesCount });
    console.log('Store: User games added, total:', userGamesCount);
  },

  deleteUserGame: async (id) => {
    await DatabaseService.deleteUserGame(id);
    const userGamesCount = await DatabaseService.getUserGamesCount();
    set({ userGamesCount });
  },

  deleteAllUserGames: async () => {
    console.log('Store: Deleting all user games');
    await DatabaseService.deleteAllUserGames();
    set({ userGamesCount: 0 });
    console.log('Store: All user games deleted');
  },

  getUserGameById: async (id) => {
    return await DatabaseService.getUserGameById(id);
  },

  refreshUserGamesCount: async () => {
    const userGamesCount = await DatabaseService.getUserGamesCount();
    set({ userGamesCount });
  },

  addMasterGames: async (newGames, onProgress) => {
    console.log('Store: Adding master games:', newGames.length);
    await DatabaseService.addMasterGames(newGames, onProgress);
    const masterGamesCount = await DatabaseService.getMasterGamesCount();
    set({ masterGamesCount });
    console.log('Store: Master games added, total:', masterGamesCount);
  },

  deleteMasterGame: async (id) => {
    await DatabaseService.deleteMasterGame(id);
    const masterGamesCount = await DatabaseService.getMasterGamesCount();
    set({ masterGamesCount });
  },

  deleteAllMasterGames: async () => {
    console.log('Store: Deleting all master games');
    await DatabaseService.deleteAllMasterGames();
    set({ masterGamesCount: 0 });
    console.log('Store: All master games deleted');
  },

  getMasterGameById: async (id) => {
    return await DatabaseService.getMasterGameById(id);
  },

  refreshMasterGamesCount: async () => {
    const masterGamesCount = await DatabaseService.getMasterGamesCount();
    set({ masterGamesCount });
  },

  // Training actions
  loadLineStats: async () => {
    const lineStats = await DatabaseService.getAllLineStats();
    set({ lineStats });
  },

  saveLineStats: async (lineStats) => {
    await DatabaseService.replaceAllLineStats(lineStats);
    set({ lineStats });
  },

  removeLineStats: async (lineId: string) => {
    await DatabaseService.deleteLineStats(lineId);
    set({ lineStats: get().lineStats.filter(s => s.lineId !== lineId) });
  },

  updateLineStats: async (updatedStat) => {
    // One row per answer. The in-memory array stays the read model so getDueLineStats
    // and every consumer remain synchronous.
    await DatabaseService.upsertLineStats(updatedStat);

    const lineStats = get().lineStats;
    const index = lineStats.findIndex(s => s.lineId === updatedStat.lineId);
    const newLineStats: LineStats[] = index >= 0
      ? lineStats.map(s => s.lineId === updatedStat.lineId ? updatedStat : s)
      : [...lineStats, updatedStat];

    set({ lineStats: newLineStats });
  },

  setTrainingSession: (session) => {
    set({ currentTrainingSession: session });
  },

  getDueLineStats: (repertoireId: string, chapterId?: string) => {
    const now = new Date();
    return get().lineStats.filter(stat => {
      const isRepertoireMatch = stat.repertoireId === repertoireId;
      const isChapterMatch = !chapterId || stat.chapterId === chapterId;
      const isDue = new Date(stat.nextReviewDate) <= now;
      return isRepertoireMatch && isChapterMatch && isDue;
    });
  },

  // Game Review actions
  loadReviewSettings: async () => {
    const stored = await DatabaseService.getSetting<ReviewSettings>('reviewSettings');
    const defaults = SettingsService.getDefaults();
    const reviewSettings: ReviewSettings = stored
      ? {
          ...defaults,
          ...stored,
          engine: { ...defaults.engine, ...stored.engine },
        }
      : defaults;
    set({ reviewSettings });
  },

  saveReviewSettings: async (updates) => {
    const current = get().reviewSettings;
    const updated: ReviewSettings = {
      ...current,
      ...updates,
      engine: updates.engine ? { ...current.engine, ...updates.engine } : current.engine,
      training: updates.training ? { ...current.training, ...updates.training } : current.training,
    };
    await DatabaseService.saveSetting('reviewSettings', updated);
    set({ reviewSettings: updated });
  },

  startGameReview: async (gameId, userColor) => {
    const state = get();
    const game = await DatabaseService.getUserGameById(gameId);

    if (!game) {
      throw new Error(`Game not found: ${gameId}`);
    }

    console.log('Store: Starting game review for:', game.id, 'userColor:', userColor);

    set({
      isAnalyzing: true,
      analysisProgress: { current: 0, total: 0, phase: 'Starting analysis...' },
    });

    try {
      // Create analyzer using the native Stockfish bridge
      const analyzer = new EngineAnalyzer((cmd) => stockfishBridge.sendCommand(cmd));
      analyzer.configure(state.reviewSettings.engine.threads);

      // Takes the engine's output for the review; released below so a board's own
      // analysis gets it back afterwards
      const releaseOutput = stockfishBridge.pushOutputHandler((line: string) => analyzer.handleLine(line));

      const analysisOptions = {
        depth: state.reviewSettings.engine.depth,
        moveTime: state.reviewSettings.engine.moveTime,
        multiPV: state.reviewSettings.engine.multiPV,
      };

      try {
        const session = await GameReviewService.startReview(
          game,
          userColor,
          analyzer,
          analysisOptions,
          (current, total) => {
            set({
              analysisProgress: {
                current,
                total,
                phase: `Analyzing position ${current} of ${total}...`,
              },
            });
          },
          state.repertoires.filter(r => !isRepertoireActive(r)).map(r => r.id),
        );

        set({ currentReviewSession: session });
        console.log('Store: Game review session started, key moves:', session.keyMoveIndices.length);
      } finally {
        releaseOutput();
      }
    } finally {
      set({ isAnalyzing: false, analysisProgress: null });
    }
  },

  advanceReviewMove: (direction) => {
    const session = get().currentReviewSession;
    if (!session) return;

    let newIndex = session.currentMoveIndex;

    switch (direction) {
      case 'next':
        newIndex = Math.min(session.moves.length - 1, newIndex + 1);
        break;
      case 'prev':
        newIndex = Math.max(0, newIndex - 1);
        break;
      case 'nextKey': {
        const nextKey = session.keyMoveIndices.find(i => i > newIndex);
        if (nextKey !== undefined) newIndex = nextKey;
        break;
      }
      case 'prevKey': {
        const prevKey = session.keyMoveIndices
          .slice()
          .reverse()
          .find(i => i < newIndex);
        if (prevKey !== undefined) newIndex = prevKey;
        break;
      }
    }

    set({
      currentReviewSession: {
        ...session,
        currentMoveIndex: newIndex,
      },
    });
  },

  completeGameReview: async () => {
    const session = get().currentReviewSession;
    if (!session) return;

    const completedSession: GameReviewSession = {
      ...session,
      isComplete: true,
      completedAt: new Date(),
    };

    const status = GameReviewService.createReviewStatus(completedSession);
    await DatabaseService.upsertGameReviewStatus(status);

    const statuses = get().gameReviewStatuses;
    const index = statuses.findIndex(s => s.gameId === session.gameId);
    const newStatuses: GameReviewStatus[] = index >= 0
      ? statuses.map(s => (s.gameId === session.gameId ? status : s))
      : [...statuses, status];

    set({ gameReviewStatuses: newStatuses, currentReviewSession: null });
    console.log('Store: Game review completed');
  },

  setReviewSession: (session) => {
    set({ currentReviewSession: session });
  },

  getUnreviewedGames: async () => {
    const state = get();
    const reviewedGameIds = new Set(
      state.gameReviewStatuses.filter(s => s.reviewed).map(s => s.gameId)
    );
    const allUserGames = await DatabaseService.getAllUserGames();
    return allUserGames.filter(g => !reviewedGameIds.has(g.id));
  },

  // Screen Settings actions
  loadScreenSettings: async () => {
    const screenSettings = await ScreenSettingsService.loadSettings();
    set({ screenSettings });
  },

  updateScreenSettings: async (screenKey, settings) => {
    const updated = await ScreenSettingsService.updateScreenSettings(screenKey, settings);
    set({ screenSettings: updated });
  },
}));

/**
 * Type Exports
 */

export type {
  // New hierarchy types
  RepertoireColor,
  OpeningType,
  RepertoireHierarchy,
  OpeningCategory,
  Opening,
  SubVariation,
  Chapter,
  Repertoire,

  // Game types
  UserGame,
  MasterGame,

  // Legacy types (for existing screens)
  ChessMove,
  ChessVariation,
  ChessChapter,
  BoardPosition,
  RepertoireViewerState,
} from './repertoire.types';

export { computeFensFromMoves, normalizeFen, isRepertoireActive } from './repertoire.types';

export type {
  // Training types
  Line,
  LineMove,
  LineStats,
  LineSelection,
  LineOrder,
  Guidance,
  TrainingConfig,
  TrainingSession,
  DrillResult,
  DrillFeedback,
  TrainingDashboardStats,
} from './training.types';

export type {
  // Game Review types
  EngineEvaluation,
  MoveAnalysis,
  KeyMoveReason,
  RepertoireMatchResult,
  MasterGameReference,
  GameReviewSession,
  GameReviewStatus,
  EngineSettings,
  ReviewSettings,
  TrainingTimingSettings,
  BookSettings,
  AnalysisProgress,
} from './gameReview.types';

export type {
  // Screen Settings types
  ScreenSettings,
  AllScreenSettings,
  ScreenKey,
} from './settings.types';

export type {
  // Opening book types
  HeroColor,
  BookRecord,
  BookKind,
  BookMoveCandidate,
  BookGame,
  BookImportFailure,
} from './book.types';

export { BookImportError, BOOK_SCHEMA_VERSION } from './book.types';

export type {
  // Online game source types
  Speed,
  GameSourceId,
  FetchSpec,
  FetchAccount,
  FetchPeriod,
  FetchFailure,
  GameSource,
} from './gameSource.types';

export { SPEEDS, FetchError, FetchCancelled, periodKey } from './gameSource.types';

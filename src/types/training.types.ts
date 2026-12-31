/**
 * Training Module Type Definitions
 * Line-based drilling with SM-2 scheduling per line
 */

import { RepertoireColor } from './repertoire.types';

// ============================================
// LINE STRUCTURES
// ============================================

/**
 * A single move within a drilling line
 */
export interface LineMove {
  san: string;
  fen: string;                    // Position AFTER this move
  preFen: string;                 // Position BEFORE this move (for testing)
  isUserMove: boolean;            // Does user need to find this move?
  nodeId: string;                 // Reference to MoveTree node
  moveNumber: number;
  isBlack: boolean;
  isCritical?: boolean;
  comment?: string;
  /** Other moves the repertoire also gives here; accepted, but not what is drilled. */
  alternatives?: string[];
}

/**
 * A complete drilling line - path from root to leaf/terminal
 */
export interface Line {
  id: string;                     // Unique hash of move sequence
  repertoireId: string;
  chapterId: string;
  moves: LineMove[];
  depth: number;                  // Total ply count
  isMainLine: boolean;            // True if all first children
  branchPoint: number | null;     // Ply where this branches from main line
}

// ============================================
// SM-2 PER-LINE TRACKING
// ============================================

/**
 * SM-2 statistics tracked per line
 */
export interface LineStats {
  lineId: string;
  repertoireId: string;
  chapterId: string;

  // SM-2 fields
  easeFactor: number;             // Default 2.5
  interval: number;               // Days until next review
  repetitions: number;            // Successful consecutive reviews
  nextReviewDate: Date;
  lastReviewDate?: Date;

  // Performance stats
  totalDrills: number;
  correctCount: number;           // Positions answered correctly first try
  mistakeCount: number;           // Positions where user made errors
}

// ============================================
// TRAINING SESSION
// ============================================

/**
 * A training session is four independent choices, not one "mode".
 *
 * They were previously flattened into a `mode` enum plus a row of booleans, which meant
 * every new drilling idea multiplied against every existing flag. Keeping them separate
 * means a new idea extends exactly one of these.
 */

/** WHICH lines go in the pool. */
export type LineSelection =
  | { kind: 'all' }
  | { kind: 'due' }
  /** Lines never drilled, in book order: picks a large repertoire up where it was left. */
  | { kind: 'new' }
  | { kind: 'recommended' }
  /** Only lines passing through this position, each trimmed to start there. */
  | { kind: 'from-position'; fen: string };

/** HOW the pool is walked. */
export type LineOrder = 'depth-first' | 'width-first' | 'random';

/**
 * Whether the board shows the answer.
 *
 * `semi-learn` teaches each (position, move) until you have played it correctly once,
 * then stops — and starts again if you later get it wrong.
 */
export type Guidance = 'none' | 'learn' | 'semi-learn';

/**
 * How the line reaches the user: on the board, on a board with the pieces hidden, or only
 * read aloud with nothing to answer. The last two leave the line's schedule alone.
 */
export type Presentation = 'board' | 'blindfold' | 'listen';

/**
 * Configuration for starting a training session
 */
export interface TrainingConfig {
  repertoireId: string;
  chapterIds?: string[];          // Optional: drill specific chapters only (empty = all)
  selection: LineSelection;
  order: LineOrder;
  guidance: Guidance;
  presentation?: Presentation;    // Absent means 'board'

  // Pool filters — independent of the axes above
  maxDepth?: number;              // Optional: limit drilling depth
  opponentBranchingOnly?: boolean;  // Skip user-move variations (only branch on opponent moves)
}

/**
 * Current training session state
 */
export interface TrainingSession {
  id: string;
  repertoireId: string;
  chapterIds: string[];           // empty = all chapters
  color: RepertoireColor;         // Which side user plays
  order: LineOrder;
  guidance: Guidance;
  presentation?: Presentation;    // Absent means 'board'
  maxDepth: number | null;        // null = no limit

  // Lines to drill (active batch, max ACTIVE_BATCH_SIZE at a time)
  lines: Line[];
  holdbackLines: Line[];          // Lines waiting to be promoted into the active set
  totalLineCount: number;         // Total lines including holdback (for progress display)
  currentLineIndex: number;
  currentMoveIndex: number;       // Index within current line's user moves

  // Width-first specific
  currentDepth: number;           // Current depth being drilled
  lineProgress: Record<string, number>;  // lineId -> last completed move index

  // Session stats
  linesCompleted: number;
  completedLineIds: string[];     // IDs of uniquely completed lines (no duplicates)
  lineMistakes: Record<string, number>;
  startedAt: Date;

  // State flags
  isComplete: boolean;
  awaitingRating: boolean;        // Waiting for user to rate completed line
}

// ============================================
// DRILL RESULTS
// ============================================

export type DrillFeedback =
  | 'correct'
  | 'incorrect'
  | 'alternative'    // Valid repertoire move, but not the expected one in this line
  | 'line-complete'
  | 'session-complete';

/**
 * Result of processing a user move during training
 */
export interface DrillResult {
  isCorrect: boolean;
  expectedMove: string;
  userMove: string;
  feedback: DrillFeedback;
  nextPosition?: {
    fen: string;
    isUserTurn: boolean;
  };
  opponentMove?: string;          // Move to auto-play
  opponentFen?: string;           // FEN after opponent move
  resultFen?: string;             // FEN after the user's move, when it was correct
}

// ============================================
// DASHBOARD STATS
// ============================================

/**
 * Aggregate stats for training dashboard
 */
export interface TrainingDashboardStats {
  repertoireId: string;
  totalLines: number;
  linesDue: number;
  linesLearned: number;           // Lines with at least 1 successful review
  averageEaseFactor: number;
  completionPercent: number;      // linesLearned / totalLines * 100
}

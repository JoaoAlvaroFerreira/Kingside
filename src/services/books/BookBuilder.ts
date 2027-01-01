/**
 * BookBuilder — builds a .kbook on the device from an online account.
 *
 * The same aggregation the desktop generator does, driven by a month-at-a-time fetch
 * instead of a 452MB file. Nothing is ever held beyond one month of games.
 *
 * Measured on device, the costs are lopsided and the design follows from that:
 *
 *   chess.js SAN replay      1,067 plies/sec  <- the floor; everything else is noise
 *   INSERT, row per call     1,586 rows/sec
 *   INSERT, 250-row VALUES  26,346 rows/sec   <- 16.6x, and why rows are batched
 *   GROUP BY over 4.19M rows          ~10 sec
 *
 * Replay dominates, so only the plies that are actually indexed go through chess.js: a
 * game runs ~95 plies and the book indexes 30, and replaying the rest to no purpose cost
 * roughly 3x the whole build.
 *
 * An ordinary account is seconds; only a many-year backfill of a prolific account is long,
 * which is what the resume markers are for.
 */

import { Platform } from 'react-native';
import { Chess } from 'chess.js';
import {
  FetchSpec,
  FetchAccount,
  FetchPeriod,
  periodKey,
  FetchCancelled,
  FetchError,
  BookRecord,
  BookKind,
  normalizeFen,
  BOOK_SCHEMA_VERSION,
} from '@types';
import { getGameSource } from '@services/gameSources';
import { scanGame, splitGames } from '@services/gameSources/pgnScan';
import { BookService, PendingBuild } from './BookService';
import { openBook } from './openBook';
import { yieldToUi } from '@utils/yieldToUi';
import * as FileSystem from 'expo-file-system/legacy';

/** Depth the book indexes. Past this, repetition is too rare to rank. */
const MAX_PLY = 30;
/** Keep every pair to here; beyond it a pair needs MIN_COUNT_DEEP occurrences. */
const FULL_PLY = 16;
const MIN_COUNT_DEEP = 2;
/**
 * Game ids kept per (position, move).
 *
 * This is the ceiling on how many games can be opened at a position: `distinct moves x
 * this`. At 8 the starting position of a 139,513-game book offered 160, and an opponent
 * with three first moves offered 24 — which reads as "that is all they played".
 *
 * Set to match POSITION_SAMPLE_LIMIT, the number the list will show: at this value a single
 * move can fill the list on its own, so a position is never short of games because its play
 * was concentrated in one continuation.
 *
 * Raising it is nearly free. Measured on a real 593,450-pair book, only 0.8% of pairs even
 * have 50 games to sample, so the id text grows 8.0MB -> 10.9MB on a 121MB book; the size is
 * dominated by the pairs with a handful of games, which are unchanged.
 */
const SAMPLE_GAMES = 50;

/**
 * Rows per multi-row INSERT, derived from the column count rather than hardcoded: SQLite
 * builds before 3.32 cap bind variables at 999 and reject a larger statement outright.
 */
const STAGING_COLUMNS = 6;
const MAX_BIND_PARAMS = 900;
const STAGING_CHUNK = Math.floor(MAX_BIND_PARAMS / STAGING_COLUMNS);

/** Rows buffered in JS before a flush. Bounds memory without shrinking the batches. */
const FLUSH_THRESHOLD = 5000;

/**
 * How long a build or refresh may run before it stops and hands back a usable book.
 *
 * Deliberately a time budget rather than a month cap, because months are not comparable
 * between accounts: measured at ~35 games/sec, two minutes is ~4,150 games, which is about
 * 1.7 months of a streamer's bullet output and over 130 months of a casual player's. A
 * month count that suited one would be absurd for the other. Time also self-corrects for a
 * slower or faster phone, which a game count would not.
 *
 * Checked at month boundaries only: a month is the resume unit, and stopping mid-month
 * could not be marked complete without risking those games being fetched twice. Overshoot
 * is therefore bounded by one month.
 */
const BUILD_BUDGET_MS = 120_000;

const RESULT_CODE: Record<string, number> = { '1-0': 1, '1/2-1/2': 0, '0-1': -1 };
const UNKNOWN_RESULT = 2;
/** book_meta key present while games are in the scratch table but not yet counted. */
const SCRATCH_FROM = 'scratch_from';

export interface BuildProgress {
  phase: string;
  periodsDone: number;
  periodsTotal: number;
  games: number;
  plies: number;
}

export interface RefreshResult {
  record: BookRecord;
  newGames: number;
  newPositions: number;
  months: number;
  /** Months still missing because the time budget ran out. Refresh again to continue. */
  remaining: number;
  seconds: number;
  /** True when the book already covered every month the source has. */
  upToDate: boolean;
}

export interface BuildResult {
  record: BookRecord;
  games: number;
  positions: number;
  unparsed: number;
  seconds: number;
  /** Months left unfetched because the time budget ran out. Refresh continues from here. */
  remaining: number;
}

type StagingRow = [string, string, number, number, number, number];

class BookBuilderClass {
  /**
   * Build (or resume) a book for the given account.
   *
   * Resumable at month granularity: each finished month is recorded in the book's own
   * `book_meta`, so a cancelled or failed run continues where it stopped instead of
   * re-fetching and re-replaying everything.
   */
  async build(
    spec: FetchSpec,
    displayName: string,
    onProgress: (p: BuildProgress) => void,
    signal: AbortSignal,
    resumeFileName?: string,
    kind: BookKind = 'master'
  ): Promise<BuildResult> {
    if (Platform.OS === 'web') {
      throw new Error('Building books is not supported on web.');
    }

    const started = Date.now();
    const names = heroNames(spec);
    const fileName = resumeFileName
      ?? `book_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.kbook`;
    const path = `${FileSystem.documentDirectory}SQLite/${fileName}`;
    await FileSystem.makeDirectoryAsync(`${FileSystem.documentDirectory}SQLite/`, {
      intermediates: true,
    }).catch(() => {});

    const db = await this.openForWriting(fileName);
    await this.createSchema(db);
    if (!resumeFileName) await BookService.discardPendingBuild();
    await BookService.setPendingBuild({ fileName, displayName, kind, spec: serialiseSpec(spec) });

    let games = 0;
    let plies = 0;
    let unparsed = 0;
    let gameId = 0;
    let remaining = 0;
    let resumable = false;

    try {
      if (resumeFileName) {
        resumable = true;
        const meta = await this.readMetaMap(db);
        // Stopped while compacting, when the scratch rows to count again may be gone already
        if (meta.created_at) {
          const { record, positions } = await this.finishBuild(db, fileName, displayName, kind);
          return {
            record, games: Number(meta.game_count) || 0, positions, unparsed, remaining,
            seconds: (Date.now() - started) / 1000,
          };
        }
        gameId = await this.rollBackToLastMonth(db);
        games = gameId;
      }

      onProgress({ phase: 'Listing months…', periodsDone: 0, periodsTotal: 0, games, plies });

      // Every account's months, newest first. A build that runs out of budget must leave
      // behind the months a player actually prepares against; oldest-first would spend the
      // whole budget a decade ago and stop before reaching anything current.
      const work: Array<{ account: FetchAccount; period: FetchPeriod }> = [];
      for (const account of spec.accounts) {
        const source = getGameSource(account.source);
        const done = await this.completedFor(db, spec, account);
        const periods = await source.listPeriods(spec, account, signal);
        for (const period of periods) {
          if (done.has(periodKey(account, period))) continue;
          work.push({ account, period });
        }
      }
      work.sort((a, b) => b.period.id.localeCompare(a.period.id));

      for (let i = 0; i < work.length; i++) {
        const { account, period } = work[i];
        if (signal.aborted) throw new FetchCancelled();
        const label = spec.accounts.length > 1
          ? `${account.username} ${period.id}`
          : period.id;

        onProgress({
          phase: `Fetching ${label}…`,
          periodsDone: i, periodsTotal: work.length, games, plies,
        });
        const pgns = await getGameSource(account.source)
          .fetchPeriod(spec, account, period, signal);

        onProgress({
          phase: `Reading ${label} (${pgns.length} games)…`,
          periodsDone: i, periodsTotal: work.length, games, plies,
        });

        const staging: StagingRow[] = [];
        for (const pgn of pgns) {
          if (signal.aborted) throw new FetchCancelled();
          gameId += 1;
          const outcome = this.ingestGame(pgn, names, gameId, staging);
          if (outcome.broke) unparsed += 1;
          plies += outcome.plies;
          games += 1;
          await this.insertGameRow(db, gameId, outcome);

          if (staging.length >= FLUSH_THRESHOLD) {
            await this.flushStaging(db, staging);
            // Replay blocks the JS thread; yielding here keeps the UI and the cancel
            // button alive through a long month.
            await yieldToUi();
            onProgress({
              phase: `Reading ${label}…`,
              periodsDone: i, periodsTotal: work.length, games, plies,
            });
          }
        }
        await this.flushStaging(db, staging);
        await this.markPeriodDone(db, account, period, gameId);
        resumable = true;
        await yieldToUi();

        if (Date.now() - started >= BUILD_BUDGET_MS && i < work.length - 1) {
          remaining = work.length - 1 - i;
          break;
        }
      }

      // Filters that match nothing are easy to write by accident (a speed the account
      // never plays, a year before they joined). Registering an empty book would put a
      // useless entry in the library and tell the user nothing about why.
      if (games === 0) {
        resumable = false;
        throw new FetchError(
          'unsupported',
          'No games matched those filters. Check the time controls, colour and year.'
        );
      }

      onProgress({
        phase: 'Aggregating positions…',
        periodsDone: work.length, periodsTotal: work.length, games, plies,
      });
      await this.aggregate(db);

      await this.writeMeta(db, spec, displayName, games);

      onProgress({
        phase: 'Compacting…',
        periodsDone: work.length, periodsTotal: work.length, games, plies,
      });
      const { record, positions } = await this.finishBuild(db, fileName, displayName, kind);
      return {
        record, games, positions, unparsed, remaining,
        seconds: (Date.now() - started) / 1000,
      };
    } catch (error) {
      try { await db.closeAsync(); } catch { /* already closed */ }
      // Finished months are worth resuming whatever stopped the build: a lost connection or a
      // rate limit is the usual reason, and starting over would fetch them all again.
      if (!resumable && !(error instanceof FetchCancelled)) {
        await FileSystem.deleteAsync(path, { idempotent: true }).catch(() => {});
        await BookService.clearPendingBuild();
      }
      throw error;
    }
  }

  private async finishBuild(
    db: any, fileName: string, displayName: string, kind: BookKind
  ): Promise<{ record: BookRecord; positions: number }> {
    await db.execAsync('DROP TABLE IF EXISTS staging; VACUUM');
    await db.closeAsync();
    const record = await BookService.registerBuiltBook(fileName, displayName, kind);
    return { record, positions: record.positionCount };
  }

  /** Carries on a build that stopped, as the kind of book it was started as. */
  resume(pending: PendingBuild, onProgress: (p: BuildProgress) => void, signal: AbortSignal): Promise<BuildResult> {
    return this.build(
      reviveSpec(pending.spec), pending.displayName, onProgress, signal, pending.fileName, pending.kind
    );
  }

  /**
   * Bring an existing book up to date with the months it does not have yet.
   *
   * Only the missing months are fetched and replayed, which is the whole point: the
   * finished-month markers written during the original build are what make a top-up cost
   * minutes instead of the hour a rebuild would.
   *
   * One deliberate approximation. The original build pruned rare deep pairs and dropped
   * `staging`, so a pair discarded then cannot be resurrected now — the counts that would
   * justify it are gone. New rows therefore survive if they are shallow, or repeat within
   * this batch, or already exist in the book. A pair seen once before and once now is the
   * case that slips through: the rarest thing the book tracks, and already below the
   * threshold on its own.
   */
  async refresh(
    record: BookRecord,
    onProgress: (p: BuildProgress) => void,
    signal: AbortSignal
  ): Promise<RefreshResult> {
    if (Platform.OS === 'web') throw new Error('Refreshing books is not supported on web.');

    const started = Date.now();
    const db = await this.openForWriting(record.fileName);

    try {
      const meta = await this.readMetaMap(db);
      const spec = meta.spec ? reviveSpec(JSON.parse(meta.spec)) : null;
      if (!spec || spec.accounts.length === 0) {
        throw new FetchError(
          'unsupported',
          'This book predates refresh support and has no record of how it was built. Rebuild it to enable refreshing.'
        );
      }
      const recovered = await this.recoverScratch(db, meta);
      // A refresh means "bring up to date", so the original end date no longer applies.
      spec.until = undefined;
      const names = heroNames(spec);

      onProgress({ phase: 'Checking for new months…', periodsDone: 0, periodsTotal: 0, games: 0, plies: 0 });

      const work: Array<{ account: FetchAccount; period: FetchPeriod }> = [];
      for (const account of spec.accounts) {
        const done = await this.completedFor(db, spec, account);
        const periods = await getGameSource(account.source).listPeriods(spec, account, signal);
        for (const period of periods) {
          if (done.has(periodKey(account, period))) continue;
          work.push({ account, period });
        }
      }
      work.sort((a, b) => b.period.id.localeCompare(a.period.id));

      let remaining = 0;
      if (work.length === 0) {
        await db.closeAsync();
        return {
          record: recovered ? await BookService.reregisterBook(record) : record,
          newGames: 0, newPositions: 0, months: 0, remaining: 0,
          seconds: 0, upToDate: true,
        };
      }

      const startId = await this.startScratch(db);
      let committed = startId;
      let gameId = startId;
      let games = 0;
      let plies = 0;

      try {
        for (let i = 0; i < work.length; i++) {
          const { account, period } = work[i];
          if (signal.aborted) throw new FetchCancelled();
          const label = spec.accounts.length > 1
            ? `${account.username} ${period.id}`
            : period.id;

          onProgress({ phase: `Fetching ${label}…`, periodsDone: i, periodsTotal: work.length, games, plies });
          const pgns = await getGameSource(account.source).fetchPeriod(spec, account, period, signal);

          const staging: StagingRow[] = [];
          for (const pgn of pgns) {
            if (signal.aborted) throw new FetchCancelled();
            gameId += 1;
            const outcome = this.ingestGame(pgn, names, gameId, staging);
            plies += outcome.plies;
            games += 1;
            await this.insertGameRow(db, gameId, outcome);
            if (staging.length >= FLUSH_THRESHOLD) {
              await this.flushStaging(db, staging);
              await yieldToUi();
              onProgress({ phase: `Reading ${label}…`, periodsDone: i, periodsTotal: work.length, games, plies });
            }
          }
          await this.flushStaging(db, staging);
          await this.markPeriodDone(db, account, period, gameId);
          committed = gameId;
          await yieldToUi();

          if (Date.now() - started >= BUILD_BUDGET_MS && i < work.length - 1) {
            remaining = work.length - 1 - i;
            break;
          }
        }
      } catch (error) {
        // Finished months are never fetched again, so a pause has to merge their positions now
        await this.mergeScratch(db, meta, committed, committed - startId);
        if (committed > startId) {
          await db.closeAsync();
          await BookService.reregisterBook(record);
        }
        throw error;
      }

      onProgress({ phase: 'Merging positions…', periodsDone: work.length, periodsTotal: work.length, games, plies });
      const newPositions = await this.mergeScratch(db, meta, committed, games);
      await db.execAsync('VACUUM');
      await db.closeAsync();

      const updated = await BookService.reregisterBook(record);
      return {
        record: updated, newGames: games, newPositions,
        months: work.length - remaining, remaining,
        seconds: (Date.now() - started) / 1000, upToDate: false,
      };
    } catch (error) {
      // The book keeps whatever months it finished
      try {
        await this.recoverScratch(db, await this.readMetaMap(db));
        await db.closeAsync();
      } catch { /* already closed */ }
      throw error;
    }
  }

  /**
   * Add games from a PGN file into an existing book.
   *
   * This is how OTB games reach an opponent's profile: the online APIs only know online
   * play, and no public API hands you an arbitrary player's over-the-board games, so those
   * arrive as a file the user already has. They merge into the same book rather than
   * becoming a separate entity — one opponent is one profile whatever the games' origin.
   *
   * The file's content hash is recorded and re-importing it is refused, which is the same
   * rule that stops a month being fetched twice: without a marker there is nothing to stop
   * the same games being counted again.
   */
  async addGamesFromPgn(
    record: BookRecord,
    pgnText: string,
    onProgress: (p: BuildProgress) => void,
    signal: AbortSignal
  ): Promise<RefreshResult> {
    if (Platform.OS === 'web') throw new Error('Adding games is not supported on web.');

    const started = Date.now();
    const db = await this.openForWriting(record.fileName);

    try {
      const meta = await this.readMetaMap(db);
      await this.recoverScratch(db, meta);
      const marker = `pgn:${hashText(pgnText)}`;
      if (meta[marker]) {
        throw new FetchError(
          'unsupported',
          'These games are already in this book — importing them again would count them twice.'
        );
      }

      const spec = meta.spec ? reviveSpec(JSON.parse(meta.spec)) : null;
      // A PGN carries no account, so "their moves" is decided by the book's own player
      // names; without them every mover looks like an opponent.
      const names = spec
        ? heroNames(spec)
        : new Set((meta.player ?? '').split(',').map(n => n.trim().toLowerCase()).filter(Boolean));

      let gameId = await this.startScratch(db);
      let games = 0;
      let plies = 0;

      const pgns = splitGames(pgnText);
      onProgress({ phase: `Reading ${pgns.length} games…`, periodsDone: 0, periodsTotal: 1, games, plies });

      const staging: StagingRow[] = [];
      for (const pgn of pgns) {
        if (signal.aborted) throw new FetchCancelled();
        gameId += 1;
        const outcome = this.ingestGame(pgn, names, gameId, staging);
        plies += outcome.plies;
        games += 1;
        await this.insertGameRow(db, gameId, outcome);
        if (staging.length >= FLUSH_THRESHOLD) {
          await this.flushStaging(db, staging);
          await yieldToUi();
          onProgress({ phase: 'Reading games…', periodsDone: 0, periodsTotal: 1, games, plies });
        }
      }
      await this.flushStaging(db, staging);

      if (games === 0) {
        throw new FetchError('unsupported', 'No games were found in that file.');
      }

      onProgress({ phase: 'Merging positions…', periodsDone: 1, periodsTotal: 1, games, plies });
      const newPositions = await this.mergeScratch(db, meta, gameId, games, marker);
      await db.execAsync('VACUUM');
      await db.closeAsync();

      const updated = await BookService.reregisterBook(record);
      return {
        record: updated, newGames: games, newPositions, months: 0, remaining: 0,
        seconds: (Date.now() - started) / 1000, upToDate: false,
      };
    } catch (error) {
      try {
        await this.recoverScratch(db, await this.readMetaMap(db));
        await db.closeAsync();
      } catch { /* already closed */ }
      throw error;
    }
  }

  /**
   * Rebuild a book's index from the games it already holds.
   *
   * `book_games` keeps every game's moves, so nothing has to be fetched again — which
   * matters because the index bakes in build-time choices (`SAMPLE_GAMES`, the prune
   * thresholds) that a later version may improve. Without this the only way to benefit is
   * to re-download an entire account.
   *
   * The replay is the same cost as the original build's, so this is minutes for an
   * ordinary account and much longer for a very large one; where a source PGN still exists
   * on a desktop, regenerating there is faster. Months and spec are left untouched: the
   * book still covers exactly what it covered.
   */
  async rebuildIndex(
    record: BookRecord,
    onProgress: (p: BuildProgress) => void,
    signal: AbortSignal
  ): Promise<RefreshResult> {
    if (Platform.OS === 'web') throw new Error('Rebuilding is not supported on web.');

    const started = Date.now();
    const db = await this.openForWriting(record.fileName);

    try {
      const meta = await this.readMetaMap(db);
      await this.recoverScratch(db, meta);
      const spec = meta.spec ? reviveSpec(JSON.parse(meta.spec)) : null;
      const names = spec
        ? heroNames(spec)
        : new Set((meta.player ?? '').split(',').map(n => n.trim().toLowerCase()).filter(Boolean));

      const totalRow = await db.getFirstAsync('SELECT COUNT(*) AS n FROM book_games') as any;
      const total = totalRow?.n ?? 0;
      if (total === 0) {
        throw new FetchError(
          'unsupported',
          'This book stores counts only, so its index cannot be rebuilt without the games.'
        );
      }

      await db.execAsync(`
        DROP TABLE IF EXISTS staging;
        CREATE TABLE staging (
          fen TEXT NOT NULL, move TEXT NOT NULL, ply INTEGER NOT NULL,
          hero INTEGER NOT NULL, result INTEGER NOT NULL, game_id INTEGER NOT NULL
        );
      `);

      let done = 0;
      let plies = 0;
      const staging: StagingRow[] = [];
      const PAGE = 500;

      for (let offset = 0; ; offset += PAGE) {
        if (signal.aborted) throw new FetchCancelled();
        const rows = await db.getAllAsync(
          'SELECT id, white, black, result, moves FROM book_games ORDER BY id LIMIT ? OFFSET ?',
          [PAGE, offset]
        ) as Array<{ id: number; white: string; black: string; result: string; moves: string }>;
        if (rows.length === 0) break;

        for (const row of rows) {
          const moves = (row.moves ?? '').split(' ').filter(Boolean);
          const outcome = this.ingestScanned(
            { White: row.white, Black: row.black, Result: row.result },
            moves, names, row.id, staging
          );
          plies += outcome.plies;
          done += 1;
        }

        await this.flushStaging(db, staging);
        await yieldToUi();
        onProgress({
          phase: `Reindexing ${done.toLocaleString()} of ${total.toLocaleString()} games…`,
          periodsDone: done, periodsTotal: total, games: done, plies,
        });
      }

      onProgress({ phase: 'Aggregating positions…', periodsDone: total, periodsTotal: total, games: done, plies });
      await this.aggregate(db);
      const positionRow = await db.getFirstAsync('SELECT COUNT(*) AS n FROM book_moves') as any;

      await db.execAsync('DROP TABLE IF EXISTS staging');
      await db.execAsync('VACUUM');
      await db.closeAsync();

      const updated = await BookService.reregisterBook(record);
      return {
        record: updated, newGames: 0, newPositions: positionRow?.n ?? 0,
        months: 0, remaining: 0, seconds: (Date.now() - started) / 1000, upToDate: false,
      };
    } catch (error) {
      try {
        await db.execAsync('DROP TABLE IF EXISTS staging');
        await db.closeAsync();
      } catch { /* already closed */ }
      throw error;
    }
  }

  /** Fold the refresh's staging rows into the existing aggregate. */
  private async mergeStaging(db: any, fullPly: number): Promise<number> {
    const before = await db.getFirstAsync('SELECT COUNT(*) AS n FROM book_moves') as any;

    await db.runAsync(
      `INSERT INTO book_moves (fen, move, n, hero_n, white_n, draw_n, black_n, sample_games)
       SELECT s.fen, s.move, COUNT(*), SUM(s.hero),
              SUM(s.result = 1), SUM(s.result = 0), SUM(s.result = -1), NULL
       FROM staging s
       GROUP BY s.fen, s.move
       HAVING MIN(s.ply) <= ?
           OR COUNT(*) >= ?
           OR EXISTS (SELECT 1 FROM book_moves b WHERE b.fen = s.fen AND b.move = s.move)
       ON CONFLICT (fen, move) DO UPDATE SET
         n       = n       + excluded.n,
         hero_n  = hero_n  + excluded.hero_n,
         white_n = white_n + excluded.white_n,
         draw_n  = draw_n  + excluded.draw_n,
         black_n = black_n + excluded.black_n`,
      [fullPly, MIN_COUNT_DEEP]
    );

    await this.mergeSampleGames(db);

    const after = await db.getFirstAsync('SELECT COUNT(*) AS n FROM book_moves') as any;
    return (after?.n ?? 0) - (before?.n ?? 0);
  }

  /**
   * Put the refresh's games at the front of each touched move's samples.
   *
   * Merged in JS rather than SQL because the list has to be trimmed on id boundaries. The
   * new games go first: they come from later months, and samples are newest-first.
   */
  private async mergeSampleGames(db: any): Promise<void> {
    const rows = await db.getAllAsync(
      `WITH ranked AS (
         SELECT s.fen, s.move, s.game_id,
                ROW_NUMBER() OVER (
                  PARTITION BY s.fen, s.move ORDER BY g.date DESC, g.id DESC
                ) AS rn
         FROM staging s
         JOIN book_games g ON g.id = s.game_id
       )
       SELECT r.fen, r.move, GROUP_CONCAT(r.game_id) AS fresh, b.sample_games AS existing
       FROM ranked r
       JOIN book_moves b ON b.fen = r.fen AND b.move = r.move
       WHERE r.rn <= ?
       GROUP BY r.fen, r.move`,
      [SAMPLE_GAMES]
    ) as Array<{ fen: string; move: string; fresh: string | null; existing: string | null }>;

    for (let i = 0; i < rows.length; i += 200) {
      for (const row of rows.slice(i, i + 200)) {
        const fresh = (row.fresh ?? '').split(',').filter(Boolean);
        const existing = (row.existing ?? '').split(',').filter(Boolean);
        const merged = [...fresh, ...existing.filter(id => !fresh.includes(id))]
          .slice(0, SAMPLE_GAMES)
          .join(',');
        await db.runAsync(
          'UPDATE book_moves SET sample_games = ? WHERE fen = ? AND move = ?',
          [merged, row.fen, row.move]
        );
      }
      await yieldToUi();
    }
  }

  private async readMetaMap(db: any): Promise<Record<string, string>> {
    const rows = await db.getAllAsync('SELECT key, value FROM book_meta') as Array<{ key: string; value: string }>;
    const meta: Record<string, string> = {};
    for (const row of rows) meta[row.key] = row.value;
    return meta;
  }

  /** Replay one game into staging rows, returning what the games table needs. */
  private ingestGame(
    pgn: string,
    names: Set<string>,
    gameId: number,
    staging: StagingRow[]
  ): IngestedGame {
    const { headers, moves } = scanGame(pgn);
    return this.ingestScanned(headers, moves, names, gameId, staging);
  }

  /** The replay itself, for games that are already split into headers and SAN. */
  private ingestScanned(
    headers: Record<string, string>,
    moves: string[],
    names: Set<string>,
    gameId: number,
    staging: StagingRow[]
  ): IngestedGame {
    const heroIsWhite = heroSide(headers, names);
    const result = RESULT_CODE[headers.Result ?? ''] ?? UNKNOWN_RESULT;

    const chess = new Chess();
    let preFen = normalizeFen(chess.fen());
    const played: string[] = [];
    let broke = false;

    for (let i = 0; i < moves.length; i++) {
      const token = moves[i];

      // Past the indexed depth no board is needed. Those moves are stored only so a game
      // can be replayed on drill-down, and the source PGN's SAN is already standard — so
      // they are copied straight through. Replaying them anyway cost ~3x, because a real
      // game runs ~95 plies where only the first 30 are ever indexed.
      if (i >= MAX_PLY) {
        played.push(token);
        continue;
      }

      let move;
      try {
        move = chess.move(token);
      } catch {
        broke = true;
        break;
      }
      played.push(move.san);
      const ply = i + 1;
      const whiteMoved = ply % 2 === 1;
      const hero = heroIsWhite !== null && whiteMoved === heroIsWhite ? 1 : 0;
      staging.push([preFen, move.san, ply, hero, result, gameId]);
      preFen = normalizeFen(chess.fen());
    }

    return { headers, played, broke, plies: played.length };
  }

  private async insertGameRow(db: any, id: number, game: IngestedGame): Promise<void> {
    const h = game.headers;
    await db.runAsync(
      `INSERT INTO book_games
       (id, white, black, result, date, eco, white_elo, black_elo, time_control, url, moves)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [
        id,
        h.White ?? '', h.Black ?? '', h.Result ?? '',
        h.UTCDate ?? h.Date ?? '', h.ECO ?? '',
        toInt(h.WhiteElo), toInt(h.BlackElo),
        h.TimeControl ?? '', h.Link ?? h.Site ?? '',
        game.played.join(' '),
      ]
    );
  }

  /** Multi-row INSERT: one round-trip per chunk instead of per row (16.6x measured). */
  private async flushStaging(db: any, staging: StagingRow[]): Promise<void> {
    if (staging.length === 0) return;
    await db.withTransactionAsync(async () => {
      for (let start = 0; start < staging.length; start += STAGING_CHUNK) {
        const slice = staging.slice(start, start + STAGING_CHUNK);
        const placeholders = slice.map(() => '(?,?,?,?,?,?)').join(',');
        const params: any[] = [];
        for (const row of slice) params.push(...row);
        await db.runAsync(
          `INSERT INTO staging (fen, move, ply, hero, result, game_id) VALUES ${placeholders}`,
          params
        );
      }
    });
    staging.length = 0;
  }

  private async createSchema(db: any): Promise<void> {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS book_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

      CREATE TABLE IF NOT EXISTS book_games (
        id           INTEGER PRIMARY KEY,
        white        TEXT, black TEXT, result TEXT, date TEXT, eco TEXT,
        white_elo    INTEGER, black_elo INTEGER,
        time_control TEXT, url TEXT,
        moves        TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS staging (
        fen     TEXT NOT NULL,
        move    TEXT NOT NULL,
        ply     INTEGER NOT NULL,
        hero    INTEGER NOT NULL,
        result  INTEGER NOT NULL,
        game_id INTEGER NOT NULL
      );
    `);
  }

  private async completedPeriods(db: any): Promise<Set<string>> {
    try {
      const rows = await db.getAllAsync(
        "SELECT key FROM book_meta WHERE key LIKE 'period:%'"
      ) as Array<{ key: string }>;
      return new Set(rows.map(r => r.key.slice('period:'.length)));
    } catch {
      return new Set();
    }
  }

  /** One statement, so a month is never marked done without the id its games end at. */
  private async markPeriodDone(
    db: any, account: FetchAccount, period: FetchPeriod, lastGameId: number
  ): Promise<void> {
    await db.runAsync(
      'INSERT OR REPLACE INTO book_meta (key, value) VALUES (?, ?), (?, ?)',
      [`period:${periodKey(account, period)}`, '1', 'last_game_id', String(lastGameId)]
    );
  }

  /** An interrupted month is fetched again whole, so what it had stored has to go. */
  private async discardGamesAfter(db: any, lastGameId: number): Promise<void> {
    await db.runAsync('DELETE FROM staging WHERE game_id > ?', [lastGameId]);
    await db.runAsync('DELETE FROM book_games WHERE id > ?', [lastGameId]);
  }

  private async rollBackToLastMonth(db: any): Promise<number> {
    const row = await db.getFirstAsync(
      "SELECT value FROM book_meta WHERE key = 'last_game_id'"
    ) as { value: string } | null;
    const lastGameId = Number(row?.value) || 0;
    // Without a checkpoint nothing says which stored games belong to a finished month
    if (!lastGameId) await db.runAsync("DELETE FROM book_meta WHERE key LIKE 'period:%'");
    await this.discardGamesAfter(db, lastGameId);
    return lastGameId;
  }

  /**
   * Journalled, because Android can kill the app in the middle of a write and a book has to
   * survive that. WAL also lets the board read the book during a long merge. Syncing is for
   * power cuts, and costs far more.
   */
  private async openForWriting(fileName: string): Promise<any> {
    const db = await openBook(fileName);
    await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA synchronous = OFF;');
    return db;
  }

  /** Empties the scratch table and notes the last game already counted, which is returned. */
  private async startScratch(db: any): Promise<number> {
    const maxRow = await db.getFirstAsync('SELECT COALESCE(MAX(id), 0) AS id FROM book_games') as any;
    const lastCounted: number = maxRow?.id ?? 0;
    await db.execAsync(`
      DROP TABLE IF EXISTS staging;
      CREATE TABLE staging (
        fen TEXT NOT NULL, move TEXT NOT NULL, ply INTEGER NOT NULL,
        hero INTEGER NOT NULL, result INTEGER NOT NULL, game_id INTEGER NOT NULL
      );
    `);
    await db.runAsync(
      'INSERT OR REPLACE INTO book_meta (key, value) VALUES (?, ?)', [SCRATCH_FROM, String(lastCounted)]
    );
    return lastCounted;
  }

  /** All or nothing, so an interrupted merge is never counted twice. */
  private async mergeScratch(
    db: any, meta: Record<string, string>, lastGameId: number, added: number, pgnMarker?: string
  ): Promise<number> {
    let newPositions = 0;
    await db.withTransactionAsync(async () => {
      await this.discardGamesAfter(db, lastGameId);
      newPositions = await this.mergeStaging(db, Number(meta.full_ply) || FULL_PLY);
      const setMeta = 'INSERT OR REPLACE INTO book_meta (key, value) VALUES (?, ?)';
      await db.runAsync(setMeta, ['game_count', String((Number(meta.game_count) || 0) + added)]);
      if (pgnMarker) await db.runAsync(setMeta, [pgnMarker, '1']);
      await db.runAsync('DELETE FROM book_meta WHERE key = ?', [SCRATCH_FROM]);
      await db.execAsync('DROP TABLE staging');
    });
    return newPositions;
  }

  /**
   * Finishes what a killed refresh left. Its whole months are marked as done and will not be
   * fetched again, so their positions have to be counted now.
   */
  private async recoverScratch(db: any, meta: Record<string, string>): Promise<boolean> {
    if (meta[SCRATCH_FROM] === undefined) return false;
    const from = Number(meta[SCRATCH_FROM]);
    const lastGameId = Math.max(from, Number(meta.last_game_id) || 0);
    await this.mergeScratch(db, meta, lastGameId, lastGameId - from);
    meta.game_count = String((Number(meta.game_count) || 0) + lastGameId - from);
    return true;
  }

  /**
   * The account-months a book already covers.
   *
   * Books written before multi-account support marked bare months (`period:2025-01`). Those
   * are still honoured for the book's first account, which is the only one they could have
   * meant — dropping them would make every existing book re-fetch its whole history.
   */
  private async completedFor(
    db: any, spec: FetchSpec, account: FetchAccount
  ): Promise<Set<string>> {
    const done = await this.completedPeriods(db);
    const isFirst = spec.accounts[0] &&
      spec.accounts[0].source === account.source &&
      spec.accounts[0].username.trim().toLowerCase() === account.username.trim().toLowerCase();

    const scoped = new Set<string>();
    for (const key of done) {
      if (key.includes(':')) scoped.add(key);
      else if (isFirst) scoped.add(`${account.source}:${account.username.trim().toLowerCase()}:${key}`);
    }
    return scoped;
  }

  /** Collapse staging into one row per surviving (position, move). */
  private async aggregate(db: any): Promise<void> {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        DROP TABLE IF EXISTS book_moves;
        CREATE TABLE book_moves (
          fen          TEXT NOT NULL,
          move         TEXT NOT NULL,
          n            INTEGER NOT NULL,
          hero_n       INTEGER NOT NULL,
          white_n      INTEGER NOT NULL,
          draw_n       INTEGER NOT NULL,
          black_n      INTEGER NOT NULL,
          sample_games TEXT,
          PRIMARY KEY (fen, move)
        ) WITHOUT ROWID;
      `);

      // The prune is a HAVING, not a WHERE: whether a pair repeats is only known once every
      // instance has been counted, so it cannot be decided while scanning.
      await db.runAsync(
        `INSERT INTO book_moves (fen, move, n, hero_n, white_n, draw_n, black_n, sample_games)
         SELECT fen, move,
                COUNT(*), SUM(hero),
                SUM(result = 1), SUM(result = 0), SUM(result = -1),
                NULL
         FROM staging
         GROUP BY fen, move
         HAVING MIN(ply) <= ? OR COUNT(*) >= ?`,
        [FULL_PLY, MIN_COUNT_DEEP]
      );

      // Samples ranked by the game's own date, never its id: id order is fetch order, which
      // runs oldest-first here and newest-first in a chess.com file, so ranking on it would
      // silently pick the oldest games from one source and the newest from another.
      await db.runAsync(
        `WITH ranked AS (
           SELECT s.fen, s.move, s.game_id,
                  ROW_NUMBER() OVER (
                    PARTITION BY s.fen, s.move ORDER BY g.date DESC, g.id DESC
                  ) AS rn
           FROM staging s
           JOIN book_moves b ON b.fen = s.fen AND b.move = s.move
           JOIN book_games g ON g.id = s.game_id
         ),
         picked AS (
           SELECT fen, move, GROUP_CONCAT(game_id) AS ids
           FROM ranked WHERE rn <= ?
           GROUP BY fen, move
         )
         UPDATE book_moves
            SET sample_games = (SELECT ids FROM picked
                                 WHERE picked.fen = book_moves.fen
                                   AND picked.move = book_moves.move)`,
        [SAMPLE_GAMES]
      );
    });
  }

  private async writeMeta(
    db: any, spec: FetchSpec, displayName: string, games: number
  ): Promise<void> {
    const entries: Array<[string, string]> = [
      ['schema_version', String(BOOK_SCHEMA_VERSION)],
      ['name', displayName],
      ['player', spec.accounts.map(a => a.username.trim()).join(', ')],
      ['source_file', spec.accounts.map(a => `${a.source}:${a.username.trim()}`).join(', ')],
      ['game_count', String(games)],
      ['max_ply', String(MAX_PLY)],
      ['full_ply', String(FULL_PLY)],
      ['min_count_deep', String(MIN_COUNT_DEEP)],
      ['has_games', '1'],
      // The whole spec, so a later refresh fetches on the same terms rather than making
      // the user re-enter filters it would then silently have to match.
      ['spec', JSON.stringify(serialiseSpec(spec))],
      ['created_at', String(Date.now())],
    ];
    for (const [key, value] of entries) {
      await db.runAsync('INSERT OR REPLACE INTO book_meta (key, value) VALUES (?, ?)', [key, value]);
    }
  }
}

interface IngestedGame {
  headers: Record<string, string>;
  played: string[];
  broke: boolean;
  plies: number;
}

/**
 * True/False if any of the book's accounts is White/Black; null if none of them played.
 *
 * A book can draw on several accounts belonging to the same person, so "the player" is any
 * of those names — matching only the account a game was fetched under would score their
 * other handle as an opponent.
 */
function heroSide(headers: Record<string, string>, names: Set<string>): boolean | null {
  if (names.size === 0) return null;
  if (names.has((headers.White ?? '').trim().toLowerCase())) return true;
  if (names.has((headers.Black ?? '').trim().toLowerCase())) return false;
  return null;
}

function heroNames(spec: FetchSpec): Set<string> {
  return new Set(spec.accounts.map(a => a.username.trim().toLowerCase()).filter(Boolean));
}

function toInt(value: string | undefined): number | null {
  const n = Number(value);
  return Number.isFinite(n) && value ? n : null;
}

/** Dates survive the settings round-trip as ISO strings; revive them on resume. */
function serialiseSpec(spec: FetchSpec): any {
  return {
    ...spec,
    since: spec.since ? spec.since.toISOString() : undefined,
    until: spec.until ? spec.until.toISOString() : undefined,
  };
}

/**
 * Read a stored spec, upgrading the single-account shape written before books could draw
 * on several. Older books hold `source` + `username`; they become a one-entry list rather
 * than being rejected, so an existing book stays refreshable.
 */
export function reviveSpec(raw: any): FetchSpec {
  const accounts: FetchAccount[] = Array.isArray(raw?.accounts)
    ? raw.accounts
    : (raw?.source && raw?.username ? [{ source: raw.source, username: raw.username }] : []);

  return {
    ...raw,
    accounts,
    speeds: raw?.speeds ?? [],
    ratedOnly: !!raw?.ratedOnly,
    standardOnly: raw?.standardOnly !== false,
    since: raw?.since ? new Date(raw.since) : undefined,
    until: raw?.until ? new Date(raw.until) : undefined,
  };
}

/**
 * A stable fingerprint of a PGN file, so the same games are not merged twice.
 *
 * FNV-1a: not cryptographic, and it does not need to be — it only has to differ between
 * files the user might import, and a collision costs one skipped import, not corruption.
 */
function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${hash.toString(16)}-${text.length}`;
}

export const BookBuilder = new BookBuilderClass();

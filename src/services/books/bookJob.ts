/**
 * The one book build or refresh that may be running.
 *
 * Kept outside the screen: leaving it does not stop the work, and coming back has to show that
 * work rather than offer to resume a file that is still being written.
 */
import { useSyncExternalStore } from 'react';
import { BookKind } from '@types';
import { reportBackgroundProgress, runInBackground } from '@services/background/backgroundWork';
import type { BuildProgress } from './BookBuilder';

interface BookJob {
  kind: BookKind;
  /** The book being refreshed; absent for a new one. */
  bookId?: string;
  progress: BuildProgress;
}

let job: BookJob | null = null;
let controller: AbortController | null = null;
const listeners = new Set<() => void>();

function setJob(next: BookJob | null): void {
  job = next;
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const getBookJob = (): BookJob | null => job;

export const useBookJob = (): BookJob | null => useSyncExternalStore(subscribe, getBookJob);

export const pauseBookJob = (): void => controller?.abort();

export async function runBookJob<T>(
  title: string,
  target: { kind: BookKind; bookId?: string },
  work: (onProgress: (p: BuildProgress) => void, signal: AbortSignal) => Promise<T>
): Promise<T> {
  if (job) throw new Error('Another download is still running.');
  const { signal } = (controller = new AbortController());
  const report = (progress: BuildProgress) => {
    setJob({ ...target, progress });
    reportBackgroundProgress(progress.phase, progress.periodsDone, progress.periodsTotal);
  };
  setJob({ ...target, progress: { phase: 'Starting…', periodsDone: 0, periodsTotal: 0, games: 0, plies: 0 } });
  try {
    return await runInBackground(title, () => work(report, signal));
  } finally {
    controller = null;
    setJob(null);
  }
}

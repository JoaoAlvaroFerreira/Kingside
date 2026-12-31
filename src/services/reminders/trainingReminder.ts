/**
 * The daily "lines are due" notification. Android only: the alarm lives in native code
 * (TrainingReminder.kt), and this decides when it first goes off.
 */

import { NativeModules } from 'react-native';
import { useStore } from '@store';
import { isRepertoireActive, LineStats, Repertoire } from '@types';
import { ReminderSettings } from './reminderSettings';

interface NativeTrainingReminder {
  schedule(at: number, hour: number, minute: number): void;
  cancel(): void;
  pickTime(hour: number, minute: number, dark: boolean): Promise<{ hour: number; minute: number } | null>;
}

const native: NativeTrainingReminder | undefined = NativeModules.TrainingReminder;

export const remindersAvailable = !!native;

/** Android's own time picker, in the app's colours. Null when it is dismissed. */
export async function pickReminderTime({ hour, minute }: ReminderSettings, dark: boolean) {
  return native ? native.pickTime(hour, minute, dark) : null;
}

/**
 * The first time the reminder should go off, or null if nothing is scheduled for review.
 * What is due only grows until the app is opened again, so from then on it repeats daily.
 */
export function firstReminderAt(
  lineStats: LineStats[],
  repertoires: Repertoire[],
  { hour, minute }: ReminderSettings,
  now: Date
): number | null {
  const chapters = new Set(repertoires.filter(isRepertoireActive).flatMap(r => r.chapters.map(ch => ch.id)));
  let earliestDue = Infinity;
  for (const stat of lineStats) {
    if (!chapters.has(stat.chapterId)) continue;
    earliestDue = Math.min(earliestDue, new Date(stat.nextReviewDate).getTime());
  }
  if (earliestDue === Infinity) return null;

  const from = Math.max(earliestDue, now.getTime() + 1);
  const at = new Date(from);
  at.setHours(hour, minute, 0, 0);
  if (at.getTime() < from) at.setDate(at.getDate() + 1);
  return at.getTime();
}

/** Keeps the alarm in step with the store. Returns the unsubscribe. */
export function startReminderSync(): () => void {
  if (!native) return () => {};
  const sync = () => {
    const { trainingReminder, lineStats, repertoires } = useStore.getState();
    const at = trainingReminder.enabled
      ? firstReminderAt(lineStats, repertoires, trainingReminder, new Date())
      : null;
    if (at === null) native.cancel();
    else native.schedule(at, trainingReminder.hour, trainingReminder.minute);
  };
  sync();
  return useStore.subscribe((state, previous) => {
    if (
      state.trainingReminder !== previous.trainingReminder ||
      state.lineStats !== previous.lineStats ||
      state.repertoires !== previous.repertoires
    ) sync();
  });
}

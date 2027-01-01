/**
 * Lets long imports and downloads carry on while the app is in the background.
 *
 * React Native pauses JS timers once the app is hidden, and Android may stop the process.
 * A foreground service running a headless task prevents both; this module starts it when
 * work begins and ends the task when the last piece of work is done. Android only -
 * elsewhere the work simply runs.
 */

import { Alert, AppRegistry, AppState, NativeModules, PermissionsAndroid, Platform } from 'react-native';

const TASK = 'KingsideBackgroundWork';
/** Android drops notification updates that arrive faster than a few per second. */
const UPDATE_INTERVAL_MS = 500;

interface NativeBackgroundWork {
  start(title: string): void;
  update(status: string, percent: number): void;
  finished(title: string, message: string): void;
}

const native: NativeBackgroundWork | undefined = NativeModules.BackgroundWork;

let running = 0;
let failed = false;
let lastUpdate = 0;
const waiting: Array<() => void> = [];

/** Runs at once, or as soon as a hidden app is opened again. */
export function whenVisible(action: () => void): void {
  if (AppState.currentState !== 'background') return action();
  const subscription = AppState.addEventListener('change', state => {
    if (state !== 'active') return;
    subscription.remove();
    action();
  });
}

/**
 * React Native loses an alert raised while the app is hidden: it parks the dialog on a
 * throwaway object and looks for it on another one on resume. Work that now finishes in the
 * background would end without a word, so those alerts wait here instead.
 */
function holdAlertsWhileHidden(): void {
  const show = Alert.alert;
  Alert.alert = (...args) => whenVisible(() => show(...args));
}

if (native) {
  holdAlertsWhileHidden();
  AppRegistry.registerHeadlessTask(TASK, () => () => new Promise<void>(resolve => {
    // Short work can be over before the service gets to start its task
    if (running === 0) resolve();
    else waiting.push(resolve);
  }));
}

async function askToNotify(): Promise<void> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return;
  // Refusal only hides the notifications
  await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
    .catch(() => {});
}

/** `title` names the work in the notification shade while it runs and once it is done. */
export async function runInBackground<T>(title: string, work: () => Promise<T>): Promise<T> {
  if (!native) return work();
  await askToNotify();
  running++;
  try {
    native.start(title);
    return await work();
  } catch (e) {
    failed = true;
    throw e;
  } finally {
    running--;
    if (running === 0) {
      waiting.splice(0).forEach(resolve => resolve());
      if (AppState.currentState !== 'active') {
        native.finished(title, failed ? "Didn't finish. Tap to open Chessfolio." : 'Finished. Tap to open Chessfolio.');
      }
      failed = false;
    }
  }
}

/** Without a total the notification shows an indeterminate bar. */
export function reportBackgroundProgress(status: string, done = 0, total = 0): void {
  if (!native || running === 0 || Date.now() - lastUpdate < UPDATE_INTERVAL_MS) return;
  lastUpdate = Date.now();
  native.update(status, total > 0 ? Math.round((done / total) * 100) : -1);
}

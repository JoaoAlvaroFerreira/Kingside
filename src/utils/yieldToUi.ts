import { AppState } from 'react-native';

/**
 * Hands the thread back so React can paint and a cancel button can be pressed.
 *
 * Never waits on a timer while the app is hidden: React Native stops them unless the background
 * service is running, and phones can refuse or end that service. Work would then hang here.
 */
export function yieldToUi(): Promise<void> {
  if (AppState.currentState === 'background') return Promise.resolve();
  return new Promise(resolve => {
    const done = () => {
      clearTimeout(timer);
      subscription.remove();
      resolve();
    };
    const timer = setTimeout(done, 0);
    const subscription = AppState.addEventListener('change', done);
  });
}

import { useEffect, useId } from 'react';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

/** Holds the screen on during long work: a sleeping phone stalls the JS thread doing it. */
export function useKeepAwakeWhile(busy: boolean): void {
  // Per caller, so one screen finishing does not release another's hold
  const tag = useId();

  useEffect(() => {
    if (!busy) return;
    // Browsers may refuse a wake lock; the work goes on either way
    const activated = activateKeepAwakeAsync(tag).catch(() => {});
    return () => {
      activated.then(() => deactivateKeepAwake(tag)).catch(() => {});
    };
  }, [busy, tag]);
}

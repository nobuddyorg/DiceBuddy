'use client';

import { useEffect } from 'react';

import type { Store } from '@/storage/store';

/** How long the store must have been busy before leaving asks first: an everyday save is done long before. */
export const LONG_WRITE_MS = 1_000;

/**
 * Asks before the page is left while the store has been busy for a while: an import or a delete made of several steps
 * would be cut short in the middle. Everyday saves never ask: each is handed to the browser and committed at once, so
 * it is kept through a reload or a closed tab (storage/backend.ts), and is over in milliseconds anyway. The listener is
 * only there while such work runs, as MDN advises, so the page stays eligible for the back/forward cache.
 */
export function useLeaveGuard(store: Store | undefined): void {
  useEffect(() => {
    if (!store) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Older browsers (Chrome before 119) ask only with this set.
      event.returnValue = true;
    };
    const stop = () => {
      clearTimeout(timer);
      window.removeEventListener('beforeunload', ask);
    };
    const unwatch = store.pending.watch((busy) => {
      stop();
      if (busy)
        timer = setTimeout(
          () => window.addEventListener('beforeunload', ask),
          LONG_WRITE_MS,
        );
    });
    return () => {
      unwatch();
      stop();
    };
  }, [store]);
}

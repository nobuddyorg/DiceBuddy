'use client';

import { useSyncExternalStore } from 'react';

const never = () => () => undefined;

/** A browser-only value read after hydration: `serverValue` while the static HTML hydrates, then `read()`. */
export function useClientValue<T>(read: () => T, serverValue: T): T {
  return useSyncExternalStore(never, read, () => serverValue);
}

/** A media query, kept in step with the system setting. False while the static HTML hydrates. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

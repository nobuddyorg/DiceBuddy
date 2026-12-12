'use client';

import { useCallback, useEffect, useState } from 'react';

/** A tab kept in the URL hash (#until), so each tab can be linked to and survives a reload. */
export function useHashTab<T extends string>(
  tabs: readonly T[],
): [T, (tab: T) => void] {
  const [tab, setTab] = useState<T>(tabs[0]);
  useEffect(() => {
    const read = () => {
      const hash = window.location.hash.slice(1);
      setTab(tabs.find((candidate) => candidate === hash) ?? tabs[0]);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [tabs]);
  // Stable for a list of tabs, so an effect that switches the tab need not run again on every render.
  const choose = useCallback(
    (next: T) => {
      setTab(next);
      history.replaceState(
        null,
        '',
        next === tabs[0] ? window.location.pathname : `#${next}`,
      );
    },
    [tabs],
  );
  return [tab, choose];
}

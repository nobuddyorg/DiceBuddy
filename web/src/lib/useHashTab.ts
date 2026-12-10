'use client';

import { useEffect, useState } from 'react';

/** A tab kept in the URL hash (#until), so each tab can be linked to and survives a reload. */
export function useHashTab<T extends string>(
  tabs: readonly T[],
): [T, (tab: T) => void] {
  const [tab, setTab] = useState<T>(tabs[0]);
  useEffect(() => {
    const read = () => {
      const hash = window.location.hash.slice(1) as T;
      setTab(tabs.includes(hash) ? hash : tabs[0]);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [tabs]);
  const choose = (next: T) => {
    setTab(next);
    history.replaceState(
      null,
      '',
      next === tabs[0] ? window.location.pathname : `#${next}`,
    );
  };
  return [tab, choose];
}

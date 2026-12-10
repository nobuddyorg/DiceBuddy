'use client';

import { useEffect, useState } from 'react';

import type { PlayerRecord, RollRecord } from '@/storage/schema';

import { useAppState } from './AppState';

/** Every roll of every session (and every player), re-read whenever something was written. */
export function useAllRolls(): {
  rolls: RollRecord[];
  players: PlayerRecord[];
  loaded: boolean;
} {
  const { store, revision } = useAppState();
  const [data, setData] = useState<{
    rolls: RollRecord[];
    players: PlayerRecord[];
    loaded: boolean;
  }>({ rolls: [], players: [], loaded: false });
  useEffect(() => {
    if (!store) return;
    let cancelled = false;
    void Promise.all([store.listAllRolls(), store.listAllPlayers()]).then(
      ([rolls, players]) => {
        if (!cancelled) setData({ rolls, players, loaded: true });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [store, revision]);
  return data;
}

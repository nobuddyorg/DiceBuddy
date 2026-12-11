'use client';

import { useLayoutEffect, useRef } from 'react';

import { diceCount } from '@/engine/dice';
import { rollPool } from '@/engine/random';
import { rollFeedback } from '@/feedback/useRollFeedback';
import { useAppState, type AppState } from '@/state/AppState';
import type { RollRecord } from '@/storage/schema';

/** The app state of the latest render, for handlers that run after an await or from a toast long after. */
export function useLatestApp(): React.RefObject<AppState> {
  const app = useAppState();
  const ref = useRef(app);
  useLayoutEffect(() => {
    ref.current = app;
  });
  return ref;
}

/** Rolls any notation into the current session, with sound and vibration as set: what the Roll button does for its pool. */
export function useRollNotation() {
  const latest = useLatestApp();
  return (notation: string) => rollWith(latest.current, notation);
}

async function rollWith(
  app: AppState,
  notation: string,
): Promise<RollRecord | undefined> {
  const parsed = app.parse(notation);
  if (!parsed.ok || diceCount(parsed.pool) === 0) return undefined;
  const results = rollPool(parsed.pool, app.random);
  rollFeedback(app.settings, diceCount(parsed.pool));
  return app.addRoll({
    pool: parsed.pool,
    results,
    source: 'digital',
    hidden: false,
  });
}

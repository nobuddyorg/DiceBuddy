'use client';

import { useCallback, useState } from 'react';

import { diceCount } from '@/engine/dice';
import { rollPool, type DieResult } from '@/engine/random';
import { rollFeedback } from '@/feedback/useRollFeedback';
import type { RollRecord } from '@/storage/schema';

import { useAppState } from './AppState';

/** Rolls the current pool (the last one built) into the current session, with sound and vibration as set. */
export function useRoller() {
  const app = useAppState();
  const parsed = app.parse(app.settings.lastPool);
  const [latestId, setLatestId] = useState<string>();

  const roll = useCallback(
    async (hidden: boolean): Promise<RollRecord | undefined> => {
      if (!parsed.ok || diceCount(parsed.pool) === 0) return undefined;
      const results = rollPool(parsed.pool, app.random);
      rollFeedback(app.settings, diceCount(parsed.pool));
      const record = await app.addRoll({
        pool: parsed.pool,
        results,
        source: 'digital',
        hidden,
      });
      setLatestId(record.id);
      return record;
    },
    [parsed, app],
  );

  const saveManual = useCallback(
    async (results: DieResult[], hidden: boolean) => {
      if (!parsed.ok) return undefined;
      const record = await app.addRoll({
        pool: parsed.pool,
        results,
        source: 'manual',
        hidden,
      });
      setLatestId(record.id);
      return record;
    },
    [parsed, app],
  );

  return { parsed, roll, saveManual, latestId };
}

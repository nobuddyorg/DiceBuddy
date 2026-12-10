'use client';

import { useCallback, useState } from 'react';

import { diceCount } from '@/engine/dice';
import { rollPool, type DieResult } from '@/engine/random';
import { resultCue } from '@/feedback/plan';
import { rollFeedback, useSoundSettings } from '@/feedback/useRollFeedback';
import type { RollRecord } from '@/storage/schema';

import { useAppState } from './AppState';
import { cachedRollOdds } from './rolls';

/** Rolls the current pool (the last one built) into the current session, with sound and vibration as set. */
export function useRoller() {
  const app = useAppState();
  const parsed = app.parse(app.settings.lastPool);
  const [latestId, setLatestId] = useState<string>();
  useSoundSettings(app.settings);

  const roll = useCallback(
    async (hidden: boolean): Promise<RollRecord | undefined> => {
      if (!parsed.ok || diceCount(parsed.pool) === 0) return undefined;
      const results = rollPool(parsed.pool, app.random);
      // A hidden roll gets no cue: the sound would give the result away.
      rollFeedback(
        app.settings,
        diceCount(parsed.pool),
        hidden
          ? undefined
          : () =>
              resultCue(
                cachedRollOdds({
                  pool: parsed.pool,
                  dice: results.map((result) => ({
                    dieId: result.die.id,
                    faceIndex: result.faceIndex,
                    face: result.face,
                  })),
                }),
              ),
      );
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

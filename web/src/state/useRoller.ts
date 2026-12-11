'use client';

import { useCallback, useState } from 'react';

import { diceCount } from '@/engine/dice';
import { rollPool, type DieResult } from '@/engine/random';
import { resultCue, type ResultCue } from '@/feedback/plan';
import { rollFeedback, useSoundSettings } from '@/feedback/useRollFeedback';
import type { RollRecord } from '@/storage/schema';

import { useAppState } from './AppState';
import { gameMasterRoll, loadedDice } from './gameMaster';
import { cachedRollOdds } from './rolls';

/** How to work out a roll's result cue, asked only when cues are on; none for a hidden roll, whose sound would give it away. */
export function rollCue(
  roll: Pick<RollRecord, 'pool' | 'dice' | 'hidden'>,
): (() => ResultCue | undefined) | undefined {
  return roll.hidden ? undefined : () => resultCue(cachedRollOdds(roll));
}

/** Rolls the current pool (the last one built) into the current session, with sound and vibration as set. */
export function useRoller() {
  const app = useAppState();
  const parsed = app.parse(app.settings.lastPool);
  const [latestId, setLatestId] = useState<string>();
  useSoundSettings(app.settings);

  // `feedback: false` when the 3D dice play the sound and vibration themselves, as they land.
  const roll = useCallback(
    async (
      hidden: boolean,
      { feedback = true }: { feedback?: boolean } = {},
    ): Promise<RollRecord | undefined> => {
      if (!parsed.ok || diceCount(parsed.pool) === 0) return undefined;
      // The game master's set-up only steers while the extra is on; the roll itself looks the same either way.
      const steered = app.settings.features.gameMaster
        ? gameMasterRoll(
            parsed.pool,
            app.settings.gameMaster,
            loadedDice(app.namedDice),
            app.random,
          )
        : undefined;
      const results = steered?.results ?? rollPool(parsed.pool, app.random);
      // A forced result is used up.
      if (steered && steered.setup !== app.settings.gameMaster)
        app.updateSettings({ gameMaster: steered.setup });
      if (feedback)
        rollFeedback(
          app.settings,
          diceCount(parsed.pool),
          rollCue({
            pool: parsed.pool,
            hidden,
            dice: results.map((result) => ({
              dieId: result.die.id,
              faceIndex: result.faceIndex,
              face: result.face,
            })),
          }),
        );
      const record = await app.addRoll({
        pool: parsed.pool,
        results,
        source: 'digital',
        hidden,
        cheat: steered?.cheat,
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

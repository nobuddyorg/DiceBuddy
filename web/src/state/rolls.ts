import type { Pool } from '@/engine/dice';
import { sumDistribution, type Distribution } from '@/engine/distribution';
import type { ScoredRoll } from '@/engine/luck';
import type { DieResult } from '@/engine/random';
import type { RollRecord, RollSource } from '@/storage/schema';

/** A key that is equal for equal pools: the dice ids, faces and counts. */
export function poolKey(pool: Pool): string {
  return pool.entries
    .map((entry) => `${entry.count}×${entry.die.id}`)
    .join('+');
}

const cache = new Map<string, Distribution | 'symbols'>();

/** The sum distribution of a pool, computed once per distinct pool; undefined for symbol pools. */
export function cachedSumDistribution(pool: Pool): Distribution | undefined {
  const key = poolKey(pool);
  let cached = cache.get(key);
  if (cached === undefined) {
    const result = sumDistribution(pool);
    cached = result.kind === 'sum' ? result.distribution : 'symbols';
    if (cache.size > 200) cache.clear();
    cache.set(key, cached);
  }
  return cached === 'symbols' ? undefined : cached;
}

export interface NewRoll {
  readonly id: string;
  readonly sessionId: string;
  readonly time: number;
  readonly pool: Pool;
  readonly results: readonly DieResult[];
  readonly source: RollSource;
  readonly hidden: boolean;
  readonly playerId?: string;
  readonly rollNumber?: number;
}

/** The stored form of a roll: every die's face with the id of the die it came from, and the total for numeric pools. */
export function rollRecord(roll: NewRoll): RollRecord {
  const numeric = roll.results.every(
    (result) => typeof result.face === 'number',
  );
  return {
    id: roll.id,
    sessionId: roll.sessionId,
    time: roll.time,
    pool: roll.pool,
    dice: roll.results.map((result) => ({
      dieId: result.die.id,
      faceIndex: result.faceIndex,
      face: result.face,
    })),
    source: roll.source,
    hidden: roll.hidden,
    ...(numeric
      ? {
          total: roll.results.reduce(
            (sum, result) => sum + (result.face as number),
            0,
          ),
        }
      : {}),
    ...(roll.playerId === undefined ? {} : { playerId: roll.playerId }),
    ...(roll.rollNumber === undefined ? {} : { rollNumber: roll.rollNumber }),
  };
}

/** The numeric rolls with their distributions: what luck is computed from. Symbol rolls have no total and are left out. */
export function scoredRolls(
  rolls: readonly RollRecord[],
): (ScoredRoll & { readonly roll: RollRecord })[] {
  return rolls.flatMap((roll) => {
    const distribution = cachedSumDistribution(roll.pool);
    return distribution !== undefined && roll.total !== undefined
      ? [{ total: roll.total, distribution, roll }]
      : [];
  });
}

/** Rolls grouped by pool, most used pool first. */
export function rollsByPool(
  rolls: readonly RollRecord[],
): { key: string; pool: Pool; rolls: RollRecord[] }[] {
  const groups = new Map<
    string,
    { key: string; pool: Pool; rolls: RollRecord[] }
  >();
  for (const roll of rolls) {
    const key = poolKey(roll.pool);
    const group = groups.get(key) ?? { key, pool: roll.pool, rolls: [] };
    group.rolls.push(roll);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.rolls.length - a.rolls.length);
}

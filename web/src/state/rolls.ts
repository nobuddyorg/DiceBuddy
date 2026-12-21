import {
  formatModifier,
  poolModifier,
  poolSigns,
  type Pool,
  type PoolEntry,
} from '@/engine/dice';
import {
  probabilityAtLeast,
  sumDistribution,
  type Distribution,
} from '@/engine/distribution';
import type { ScoredRoll } from '@/engine/luck';
import { rollOdds, totalOdds, type RollOdds } from '@/engine/odds';
import { rollTotal, type DieResult } from '@/engine/random';
import type {
  Cheat,
  RollInput,
  RollRecord,
  RollSource,
} from '@/storage/schema';

/**
 * A key that is equal for equal pools: the dice ids, faces, counts and signs, and the modifier (2d6, 2d6+1 and
 * 2d6-1d4 differ).
 */
export function poolKey(pool: Pool): string {
  return (
    pool.entries
      .map(
        (entry) => `${entry.negative ? '-' : ''}${entry.count}×${entry.die.id}`,
      )
      .join('+') + formatModifier(poolModifier(pool))
  );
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
  readonly via?: RollInput;
  readonly hidden: boolean;
  readonly playerId?: string;
  readonly rollNumber?: number;
  readonly cheat?: Cheat;
}

/**
 * The stored form of a roll: every die's face with the id of the die it came from, and the total for numeric pools,
 * the pool's modifier included (the faces alone are in `dice`). The modifier itself is stored with the pool.
 */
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
    ...(roll.via === undefined ? {} : { via: roll.via }),
    hidden: roll.hidden,
    ...(numeric ? { total: rollTotal(roll.pool, roll.results) } : {}),
    ...(roll.playerId === undefined ? {} : { playerId: roll.playerId }),
    ...(roll.rollNumber === undefined ? {} : { rollNumber: roll.rollNumber }),
    ...(roll.cheat === undefined ? {} : { cheat: roll.cheat }),
  };
}

/** Where a roll came from, as the log says it: a smart die's or a camera-read roll is a manual one that names its origin. */
export function rollOrigin(
  roll: Pick<RollRecord, 'source' | 'via'>,
): RollSource | RollInput {
  return roll.via ?? roll.source;
}

/** A roll a game master steered: it says nothing about luck or the dice, so every figure leaves it out. */
export function isCheated(roll: Pick<RollRecord, 'cheat'>): boolean {
  return roll.cheat !== undefined;
}

/** The rolls every figure is computed from: all but the steered ones. */
export function honestRolls<T extends Pick<RollRecord, 'cheat'>>(
  rolls: readonly T[],
): T[] {
  return rolls.filter((roll) => !isCheated(roll));
}

/** The numeric rolls with their distributions: what luck is computed from. Symbol and steered rolls are left out. */
export function scoredRolls(
  rolls: readonly RollRecord[],
): (ScoredRoll & { readonly roll: RollRecord })[] {
  return honestRolls(rolls).flatMap((roll) => {
    const distribution = cachedSumDistribution(roll.pool);
    return distribution !== undefined && roll.total !== undefined
      ? [{ total: roll.total, distribution, roll }]
      : [];
  });
}

/** Rolls grouped by pool, most used pool first; steered rolls are left out. */
export function rollsByPool(
  rolls: readonly RollRecord[],
): { key: string; pool: Pool; rolls: RollRecord[] }[] {
  const groups = new Map<
    string,
    { key: string; pool: Pool; rolls: RollRecord[] }
  >();
  for (const roll of honestRolls(rolls)) {
    const key = poolKey(roll.pool);
    const group = groups.get(key) ?? { key, pool: roll.pool, rolls: [] };
    group.rolls.push(roll);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.rolls.length - a.rolls.length);
}

/** The odds of a rolled result, with the pool's sum distribution computed once per pool rather than on every render. */
export function cachedRollOdds(
  roll: Pick<RollRecord, 'pool' | 'dice'>,
): RollOdds {
  const distribution = cachedSumDistribution(roll.pool);
  if (distribution === undefined)
    return rollOdds(
      roll.pool,
      roll.dice.map((die) => die.face),
    );
  return {
    kind: 'sum',
    total: totalOdds(distribution, rollTotal(roll.pool, roll.dice)),
  };
}

/**
 * Each die's face as it counts towards the total: as shown, or negative for a die taken away (the d4 of 1d20-1d4
 * showing 3 counts -3), so a list of them adds up. Only numeric dice are ever taken away.
 */
export function signedFaces(
  roll: Pick<RollRecord, 'pool' | 'dice'>,
): RollRecord['dice'][number]['face'][] {
  const signs = poolSigns(roll.pool);
  return roll.dice.map((die, index) =>
    // 0 − face, not −face: a 0 taken away is 0, never −0 (which reads "-0").
    signs[index] === -1 ? 0 - (die.face as number) : die.face,
  );
}

/**
 * One kind of die of a roll: its pool entry, what each of its dice showed and, for a numeric die, their sum, negative
 * for dice taken away (the d4 of `1d20-1d4` showing 3 gives -3), so the subtotals add up to the total.
 */
export interface DiceGroup {
  readonly entry: PoolEntry;
  readonly dice: RollRecord['dice'];
  readonly subtotal?: number;
}

/** A roll's dice grouped by kind, in pool order: 5d6+22d100+20d20 gives three groups of 5, 22 and 20 dice. */
export function diceGroups(
  roll: Pick<RollRecord, 'pool' | 'dice'>,
): DiceGroup[] {
  let start = 0;
  return roll.pool.entries.map((entry) => {
    const dice = roll.dice.slice(start, start + entry.count);
    start += entry.count;
    const numeric = dice.every((die) => typeof die.face === 'number');
    return {
      entry,
      dice,
      ...(numeric
        ? {
            // Faces taken away one by one from 0, so a 0 taken away is 0 and never −0.
            subtotal: dice.reduce(
              (sum, die) =>
                entry.negative
                  ? sum - (die.face as number)
                  : sum + (die.face as number),
              0,
            ),
          }
        : {}),
    };
  });
}

/** P(subtotal or more) for a group of numeric dice: how lucky that kind of die was this roll; undefined for symbols. */
export function groupAtLeast(group: DiceGroup): number | undefined {
  // Stryker disable next-line ConditionalExpression: a group without a subtotal has a symbol face, so its die has no sum distribution either; the check is for the types.
  if (group.subtotal === undefined) return undefined;
  const distribution = cachedSumDistribution({ entries: [group.entry] });
  return distribution && probabilityAtLeast(distribution, group.subtotal);
}

/** A roll is shown by kind of die, with subtotals, when it mixes kinds or has more dice than fit in a line. */
export const GROUP_DICE_ABOVE = 10;

export function showGrouped(pool: Pool): boolean {
  return (
    pool.entries.length > 1 ||
    pool.entries.reduce((sum, entry) => sum + entry.count, 0) > GROUP_DICE_ABOVE
  );
}

/** A set worth offering to save as a favourite: more than one kind of die, more than five dice, or a modifier. */
export function worthSaving(pool: Pool): boolean {
  return (
    pool.entries.length > 1 ||
    pool.entries.reduce((sum, entry) => sum + entry.count, 0) > 5 ||
    poolModifier(pool) !== 0
  );
}

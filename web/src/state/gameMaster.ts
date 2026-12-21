// The game master's tools (issue #74): forced results, range limits, loaded dice and fudging a hidden roll. The
// sampling itself is in engine/steer.ts; this is what the Roll page sets up and the roller applies.
import {
  expandPool,
  isNumericPool,
  poolModifier,
  poolSigns,
  type Die,
  type Pool,
} from '@/engine/dice';
import {
  rollPool,
  rollTotal,
  type DieResult,
  type RandomSource,
} from '@/engine/random';
import {
  affordable,
  isUniform,
  limitedTotal,
  steeredRoll,
  validWeights,
  type SteeredDie,
  type SteerProblem,
  type TotalLimit,
} from '@/engine/steer';
import type {
  Cheat,
  DieOutcome,
  GameMasterSetup,
  NamedDieRecord,
  PoolSteering,
  RollRecord,
} from '@/storage/schema';

import { poolKey } from './rolls';

/** The weights of the loaded named dice, by die id; a fair die has none. */
export type LoadedDice = ReadonlyMap<string, readonly number[]>;

export function loadedDice(records: readonly NamedDieRecord[]): LoadedDice {
  return new Map(
    records.flatMap((record) =>
      record.weights !== undefined &&
      validWeights(record.weights, record.faces.length) &&
      !isUniform(record.weights)
        ? [[record.id, record.weights] as const]
        : [],
    ),
  );
}

/** How many forced results can wait for one pool: a scene's worth, not an evening's. */
export const MAX_QUEUE = 20;

export function steeringFor(
  setup: GameMasterSetup,
  pool: Pool,
): PoolSteering | undefined {
  return setup.pools[poolKey(pool)];
}

/** A range limit: allowed faces per kind of die and bounds on the total. */
export type PoolLimit = Omit<PoolSteering, 'next'>;

export function hasLimit(steering: PoolLimit | undefined): boolean {
  return (
    steering !== undefined &&
    (steering.allowed !== undefined ||
      steering.min !== undefined ||
      steering.max !== undefined)
  );
}

/** The set-up with one pool's steering replaced; a pool with nothing left to steer is dropped. */
function withSteering(
  setup: GameMasterSetup,
  pool: Pool,
  steering: PoolSteering,
): GameMasterSetup {
  const key = poolKey(pool);
  const pools = Object.fromEntries(
    Object.entries(setup.pools).filter(([other]) => other !== key),
  );
  if (steering.next.length > 0 || hasLimit(steering)) pools[key] = steering;
  return { pools };
}

/** Puts a result at the end of the pool's queue; a full queue stays as it is. */
export function enqueue(
  setup: GameMasterSetup,
  pool: Pool,
  faceIndices: readonly number[],
): GameMasterSetup {
  const steering = steeringFor(setup, pool) ?? { next: [] };
  if (steering.next.length >= MAX_QUEUE) return setup;
  return withSteering(setup, pool, {
    ...steering,
    next: [...steering.next, [...faceIndices]],
  });
}

export function clearQueue(
  setup: GameMasterSetup,
  pool: Pool,
): GameMasterSetup {
  const steering = steeringFor(setup, pool);
  return steering
    ? withSteering(setup, pool, { ...steering, next: [] })
    : setup;
}

/** Sets the pool's range limit, or removes it (undefined). */
export function setLimit(
  setup: GameMasterSetup,
  pool: Pool,
  limit: PoolLimit | undefined,
): GameMasterSetup {
  const next = steeringFor(setup, pool)?.next ?? [];
  return withSteering(setup, pool, { next, ...limit });
}

/**
 * The dice of a pool as a steered roll sees them: each with its weights, loaded or not, and 0 for a face not allowed;
 * a die taken away (the d4 of 1d20-1d4) says so, so a limit on the total counts it negative.
 */
export function steeredDice(
  pool: Pool,
  loaded: LoadedDice,
  allowed?: PoolLimit['allowed'],
): SteeredDie[] {
  const signs = poolSigns(pool);
  return expandPool(pool).map((die, position) => {
    const weights = loaded.get(die.id) ?? die.faces.map(() => 1);
    const faces = allowed?.[die.id];
    return {
      die,
      weights: weights.map((weight, index) =>
        faces === undefined || faces.includes(index) ? weight : 0,
      ),
      ...(signs[position] === -1 ? { negative: true } : {}),
    };
  });
}

/**
 * The bounds on the total, for a numeric pool with any set; symbol pools have no total to bound. They bound the total
 * the table sees, the pool's modifier included: "never below 5" on 1d6+2 allows faces 3 to 6.
 */
function totalLimit(pool: Pool, limit: PoolLimit): TotalLimit | undefined {
  return isNumericPool(pool) &&
    (limit.min !== undefined || limit.max !== undefined)
    ? { min: limit.min, max: limit.max, modifier: poolModifier(pool) }
    : undefined;
}

/** Why a limit cannot be used for the pool (nothing could be rolled, or the pool is too big), or undefined when it can. */
export function limitProblem(
  pool: Pool,
  limit: PoolLimit,
  loaded: LoadedDice,
): SteerProblem | undefined {
  const dice = steeredDice(pool, loaded, limit.allowed);
  const total = totalLimit(pool, limit);
  if (total === undefined)
    return dice.every((entry) => entry.weights.some((weight) => weight > 0))
      ? undefined
      : 'impossible';
  if (!affordable(dice)) return 'tooLarge';
  return limitedTotal(dice, total) ? undefined : 'impossible';
}

/** Whether a queued result still fits the pool's dice: a named die's faces may have changed since. */
function fits(faceIndices: readonly number[], dice: readonly Die[]): boolean {
  return (
    faceIndices.length === dice.length &&
    faceIndices.every(
      (faceIndex, index) => faceIndex < dice[index].faces.length,
    )
  );
}

export interface GameMasterRoll {
  readonly results: DieResult[];
  readonly cheat?: Cheat;
  /** The set-up after the roll: a forced result is used up. */
  readonly setup: GameMasterSetup;
}

/**
 * A roll with the game master's set-up applied: the next forced result first, else the range limit and loaded dice,
 * else a plain fair roll. A limit that loaded weights have made impossible since it was set falls back to a fair roll
 * rather than refusing at the table.
 */
export function gameMasterRoll(
  pool: Pool,
  setup: GameMasterSetup,
  loaded: LoadedDice,
  source: RandomSource,
): GameMasterRoll {
  const steering = steeringFor(setup, pool);
  const dice = expandPool(pool);
  if (steering && steering.next.length > 0) {
    const [next, ...rest] = steering.next;
    const used = withSteering(setup, pool, { ...steering, next: rest });
    if (!fits(next, dice)) return gameMasterRoll(pool, used, loaded, source);
    return {
      results: next.map((faceIndex, index) => ({
        die: dice[index],
        faceIndex,
        face: dice[index].faces[faceIndex],
      })),
      cheat: 'forced',
      setup: used,
    };
  }
  const limited = hasLimit(steering);
  if (limited || dice.some((die) => loaded.has(die.id))) {
    const limit: PoolLimit = steering ?? {};
    const steered = steeredRoll(
      steeredDice(pool, loaded, limit.allowed),
      totalLimit(pool, limit),
      source,
    );
    if (steered.ok)
      return {
        results: steered.results,
        cheat: limited ? 'limited' : 'loaded',
        setup,
      };
  }
  return { results: rollPool(pool, source), setup };
}

/**
 * Faces of the pool that make the total, the pool's modifier included, picked as a fair roll that landed there would;
 * undefined when none can.
 */
export function facesForTotal(
  pool: Pool,
  total: number,
  source: RandomSource,
): number[] | undefined {
  const steered = steeredRoll(
    steeredDice(pool, new Map()),
    { min: total, max: total, modifier: poolModifier(pool) },
    source,
  );
  return steered.ok
    ? steered.results.map((result) => result.faceIndex)
    : undefined;
}

/**
 * The roll as fudged: the chosen faces, its total (the pool's modifier included, as for any roll), the flag, and the
 * faces it really showed (kept from a first fudge).
 */
export function fudgedRoll(
  roll: RollRecord,
  faceIndices: readonly number[],
): RollRecord {
  if (
    faceIndices.every(
      (faceIndex, index) => faceIndex === roll.dice[index].faceIndex,
    )
  )
    return roll;
  const dice = expandPool(roll.pool);
  const outcomes: DieOutcome[] = faceIndices.map((faceIndex, index) => ({
    dieId: dice[index].id,
    faceIndex,
    face: dice[index].faces[faceIndex],
  }));
  return {
    ...roll,
    dice: outcomes,
    ...(roll.total === undefined
      ? {}
      : {
          total: rollTotal(roll.pool, outcomes),
        }),
    cheat: 'fudge',
    fudgedFrom: roll.fudgedFrom ?? roll.dice,
  };
}

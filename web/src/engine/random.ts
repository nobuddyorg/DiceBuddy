import {
  expandPool,
  poolModifier,
  poolSigns,
  type Die,
  type Face,
  type Pool,
} from './dice';

/** Where randomness comes from: uniformly distributed unsigned 32-bit integers. Injected, never global. */
export interface RandomSource {
  /** Shown in the app, so the user knows what the dice are rolled with. */
  readonly name: string;
  nextUint32(): number;
}

const UINT32_RANGE = 2 ** 32;

/**
 * A uniform integer in [0, n) by rejection sampling: draws at or above the largest multiple of n below 2³² are
 * thrown away, so no value is favoured the way `x % n` favours the low ones.
 */
export function uniformInt(source: RandomSource, n: number): number {
  if (!Number.isInteger(n) || n < 1 || n > UINT32_RANGE) {
    throw new RangeError('n must be an integer from 1 to 2^32');
  }
  const limit = UINT32_RANGE - (UINT32_RANGE % n);
  for (;;) {
    const draw = source.nextUint32();
    if (draw < limit) return draw % n;
  }
}

/** One die result: the face and the die it came from. */
export interface DieResult {
  readonly die: Die;
  readonly faceIndex: number;
  readonly face: Face;
}

export function rollDie(die: Die, source: RandomSource): DieResult {
  const faceIndex = uniformInt(source, die.faces.length);
  return { die, faceIndex, face: die.faces[faceIndex] };
}

/** Rolls every die of the pool once, in pool order. */
export function rollPool(pool: Pool, source: RandomSource): DieResult[] {
  return expandPool(pool).map((die) => rollDie(die, source));
}

/** The sum of the numeric faces; callers only ask for numeric pools. */
export function totalOf(results: readonly { readonly face: Face }[]): number {
  return results.reduce(
    (sum, result) => sum + (typeof result.face === 'number' ? result.face : 0),
    0,
  );
}

/**
 * What the dice of a roll add up to, without the modifier: each face in pool order, taken away for the dice the pool
 * takes away (`1d20-1d4` showing 15 and 3 makes 12).
 */
export function diceTotal(
  pool: Pool,
  results: readonly { readonly face: Face }[],
): number {
  const signs = poolSigns(pool);
  return results.reduce((sum, result, index) => {
    if (typeof result.face !== 'number') return sum;
    return signs[index] === -1 ? sum - result.face : sum + result.face;
  }, 0);
}

/** A roll's total: the sum of its faces, less those of dice taken away, and the pool's modifier. */
export function rollTotal(
  pool: Pool,
  results: readonly { readonly face: Face }[],
): number {
  return diceTotal(pool, results) + poolModifier(pool);
}

interface CryptoLike {
  getRandomValues<T extends ArrayBufferView>(array: T): T;
}

/** The default source: the browser's cryptographically secure generator, drawn in batches. */
export function cryptoSource(
  crypto: CryptoLike = globalThis.crypto,
): RandomSource {
  const buffer = new Uint32Array(64);
  let next = buffer.length;
  return {
    name: 'crypto.getRandomValues',
    nextUint32() {
      if (next >= buffer.length) {
        crypto.getRandomValues(buffer);
        next = 0;
      }
      return buffer[next++];
    },
  };
}

/** splitmix32: spreads any 32-bit seed over the generator state, so seeds 1 and 2 give unrelated runs. */
function splitmix32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x9e3779b9) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return (z ^ (z >>> 16)) >>> 0;
  };
}

/** A reproducible source (xoshiro128**) for tests and the learn mode: the same seed replays the same rolls. */
export function seededSource(seed: number): RandomSource {
  const init = splitmix32(seed);
  const s = [init(), init(), init(), init()];
  const rotl = (x: number, k: number) => ((x << k) | (x >>> (32 - k))) >>> 0;
  return {
    name: `seeded (xoshiro128**, seed ${seed >>> 0})`,
    nextUint32() {
      const result = Math.imul(rotl(Math.imul(s[1], 5) >>> 0, 7), 9) >>> 0;
      const t = (s[1] << 9) >>> 0;
      s[2] ^= s[0];
      s[3] ^= s[1];
      s[1] ^= s[2];
      s[0] ^= s[3];
      s[2] ^= t;
      s[3] = rotl(s[3], 11);
      return result;
    },
  };
}

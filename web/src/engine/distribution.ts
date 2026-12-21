import {
  expandPool,
  isNumericFace,
  isNumericPool,
  poolModifier,
  type Die,
  type Face,
  type Pool,
} from './dice';

/** An exact discrete distribution over consecutive integers: `probabilities[i]` is P(X = min + i). */
export interface Distribution {
  readonly min: number;
  readonly probabilities: readonly number[];
}

/** The distribution of a single numeric die. */
export function dieDistribution(die: Die): Distribution {
  const values = die.faces.filter(isNumericFace);
  if (values.length !== die.faces.length) {
    throw new TypeError('a die with symbol faces has no sum');
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const probabilities = new Array<number>(max - min + 1).fill(0);
  for (const value of values) probabilities[value - min] += 1 / values.length;
  return { min, probabilities };
}

/** The distribution of X + Y for independent X and Y: a discrete convolution. */
export function convolve(a: Distribution, b: Distribution): Distribution {
  const left = a.probabilities;
  const right = b.probabilities;
  const probabilities = new Array<number>(left.length + right.length - 1).fill(
    0,
  );
  // Plain loops rather than forEach callbacks: 22d100 multiplies arrays of over a thousand entries, and a phone feels it.
  for (let i = 0; i < left.length; i++) {
    const pa = left[i];
    // Stryker disable next-line ConditionalExpression: skipping an impossible value only saves adding zeros.
    if (pa === 0) continue;
    for (let j = 0; j < right.length; j++)
      probabilities[i + j] += pa * right[j];
  }
  return { min: a.min + b.min, probabilities };
}

/** The distribution of -X: the same chances, mirrored around 0. */
export function negate(distribution: Distribution): Distribution {
  return {
    // 0 − max rather than −max: a die whose highest face is 0 starts at 0, never at −0 (which would print as "-0").
    min: 0 - maxValue(distribution),
    probabilities: [...distribution.probabilities].reverse(),
  };
}

/** A die rolled `count` times, by repeated squaring so 100d20 costs a handful of convolutions. */
function power(base: Distribution, count: number): Distribution {
  let result: Distribution = { min: 0, probabilities: [1] };
  let square = base;
  let remaining = count;
  while (remaining > 0) {
    if (remaining % 2 === 1) result = convolve(result, square);
    remaining = Math.floor(remaining / 2);
    // Stryker disable next-line ConditionalExpression,EqualityOperator: it only skips a last squaring whose result is never used.
    if (remaining > 0) square = convolve(square, square);
  }
  return result;
}

export type SumResult =
  | { readonly kind: 'sum'; readonly distribution: Distribution }
  | { readonly kind: 'symbols' };

/**
 * The exact distribution of the pool's total, its modifier included, or `symbols` when a die has symbol faces and
 * there is nothing to sum. A modifier moves every total by the same amount: the chances stay exactly those of the dice.
 * Dice taken away (`1d20-1d4`) are added as their mirror image, -X, so the totals may run below zero.
 */
export function sumDistribution(pool: Pool): SumResult {
  if (!isNumericPool(pool)) return { kind: 'symbols' };
  const distribution = pool.entries.reduce<Distribution>(
    (total, entry) => {
      const dice = power(dieDistribution(entry.die), entry.count);
      return convolve(total, entry.negative ? negate(dice) : dice);
    },
    { min: poolModifier(pool), probabilities: [1] },
  );
  return { kind: 'sum', distribution };
}

/** Like sumDistribution, for callers that already know the pool is numeric. */
export function numericSumDistribution(pool: Pool): Distribution {
  const result = sumDistribution(pool);
  if (result.kind !== 'sum') throw new TypeError('the pool has symbol dice');
  return result.distribution;
}

export function maxValue(distribution: Distribution): number {
  return distribution.min + distribution.probabilities.length - 1;
}

/** P(X = x). */
export function probabilityEqual(
  distribution: Distribution,
  x: number,
): number {
  const index = x - distribution.min;
  return index >= 0 && index < distribution.probabilities.length
    ? distribution.probabilities[index]
    : 0;
}

/** P(X ≤ x), clamped to [0, 1] against rounding. */
export function probabilityAtMost(
  distribution: Distribution,
  x: number,
): number {
  let total = 0;
  const last = Math.min(
    x - distribution.min,
    distribution.probabilities.length - 1,
  );
  for (let index = 0; index <= last; index++)
    total += distribution.probabilities[index];
  return clampProbability(total);
}

/** P(X ≥ x), summed from the top so tiny tails keep their precision. */
export function probabilityAtLeast(
  distribution: Distribution,
  x: number,
): number {
  let total = 0;
  const first = Math.max(x - distribution.min, 0);
  for (
    let index = distribution.probabilities.length - 1;
    index >= first;
    index--
  ) {
    total += distribution.probabilities[index];
  }
  return clampProbability(total);
}

export function clampProbability(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Each value with its probability, skipping impossible ones. */
export function outcomes(
  distribution: Distribution,
): { value: number; probability: number }[] {
  return distribution.probabilities
    .map((probability, index) => ({
      value: distribution.min + index,
      probability,
    }))
    .filter((outcome) => outcome.probability > 0);
}

export interface Summary {
  readonly mean: number;
  readonly variance: number;
  readonly standardDeviation: number;
  readonly median: number;
  readonly min: number;
  readonly max: number;
}

/** Mean, variance, standard deviation, median (smallest x with P(X ≤ x) ≥ ½), min and max of possible values. */
export function summarize(distribution: Distribution): Summary {
  const possible = outcomes(distribution);
  const mean = possible.reduce(
    (sum, { value, probability }) => sum + value * probability,
    0,
  );
  const variance = Math.max(
    0,
    possible.reduce(
      (sum, { value, probability }) => sum + (value - mean) ** 2 * probability,
      0,
    ),
  );
  let cumulative = 0;
  // Tolerance: 2d6's P(X ≤ 7) is 0.5833…, but 1d2's P(X ≤ 1) is exactly ½ and may land a hair below in floating point.
  const median =
    possible.find(({ probability }) => {
      cumulative += probability;
      // Stryker disable next-line EqualityOperator: no sum of probabilities lands on exactly ½ − 10⁻¹², so >= and > agree.
      return cumulative >= 0.5 - 1e-12;
    })?.value ?? possible[possible.length - 1].value;
  return {
    mean,
    variance,
    standardDeviation: Math.sqrt(variance),
    median,
    min: possible[0].value,
    max: possible[possible.length - 1].value,
  };
}

/** What a single die's face is tested against when counting dice. */
export type FaceCondition =
  | { readonly kind: 'equals'; readonly value: number }
  | { readonly kind: 'atLeast'; readonly value: number }
  | { readonly kind: 'atMost'; readonly value: number }
  | { readonly kind: 'symbol'; readonly label: string };

export function faceMeets(face: Face, condition: FaceCondition): boolean {
  if (condition.kind === 'symbol') return face === condition.label;
  if (!isNumericFace(face)) return false;
  if (condition.kind === 'equals') return face === condition.value;
  if (condition.kind === 'atLeast') return face >= condition.value;
  return face <= condition.value;
}

/** The chance that one die shows a face meeting the condition. */
export function successProbability(die: Die, condition: FaceCondition): number {
  return (
    die.faces.filter((face) => faceMeets(face, condition)).length /
    die.faces.length
  );
}

/** How many dice of the pool meet the condition: a Poisson-binomial distribution, so mixed dice work. */
export function countDistribution(
  pool: Pool,
  condition: FaceCondition,
): Distribution {
  let probabilities = [1];
  for (const die of expandPool(pool)) {
    const p = successProbability(die, condition);
    const next = new Array<number>(probabilities.length + 1).fill(0);
    probabilities.forEach((current, successes) => {
      next[successes] += current * (1 - p);
      next[successes + 1] += current * p;
    });
    probabilities = next;
  }
  return { min: 0, probabilities };
}

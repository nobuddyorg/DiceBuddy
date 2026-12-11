// Two pools rolled against each other: who comes out ahead, and by how much. A is "the first pool", B "the second".

import { binsFor, layoutBins, TAIL_PROBABILITY, type Bin } from './bins';
import {
  clampProbability,
  convolve,
  maxValue,
  type Distribution,
} from './distribution';

export interface HeadToHead {
  /** P(A > B). */
  readonly win: number;
  /** P(A = B). */
  readonly tie: number;
  /** P(A < B). */
  readonly loss: number;
  /** E[A − B], the expected margin. */
  readonly mean: number;
  /** The standard deviation of A − B: √(Var A + Var B), the two being independent. */
  readonly standardDeviation: number;
}

/** P(X ≤ index-th value) for every index, summed from the bottom, and P(X ≥ it), summed from the top. */
function cumulative(distribution: Distribution) {
  const p = distribution.probabilities;
  const below = new Float64Array(p.length + 1);
  const above = new Float64Array(p.length + 1);
  // Stryker disable next-line EqualityOperator: one step more writes past the end of the Float64Array, which ignores it.
  for (let i = 0; i < p.length; i++) below[i + 1] = below[i] + p[i];
  for (let i = p.length - 1; i >= 0; i--) above[i] = above[i + 1] + p[i];
  return {
    /** P(X ≤ x), 0 below the smallest value. */
    atMost(x: number): number {
      const index = x - distribution.min;
      if (index < 0) return 0;
      return below[Math.min(index + 1, p.length)];
    },
    /** P(X ≥ x), 0 above the largest value. */
    atLeast(x: number): number {
      const index = x - distribution.min;
      // Stryker disable next-line EqualityOperator: at the length itself the running sum is 0 as well.
      if (index >= p.length) return 0;
      return above[Math.max(index, 0)];
    },
  };
}

function moments(distribution: Distribution): [mean: number, variance: number] {
  let mean = 0;
  distribution.probabilities.forEach(
    (p, i) => (mean += p * (distribution.min + i)),
  );
  let variance = 0;
  distribution.probabilities.forEach(
    (p, i) => (variance += p * (distribution.min + i - mean) ** 2),
  );
  return [mean, variance];
}

/**
 * Who wins, exactly: P(A > B) = Σₐ P(A = a) · P(B < a), and the same for ties and losses. Each costs one pass over A
 * with B's running sums, so even two pools with tens of thousands of totals each are quick.
 */
export function headToHead(a: Distribution, b: Distribution): HeadToHead {
  const B = cumulative(b);
  let win = 0;
  let tie = 0;
  let loss = 0;
  a.probabilities.forEach((pa, i) => {
    // Stryker disable next-line ConditionalExpression: a value that cannot come up adds 0 to each sum; skipping it only saves the work.
    if (pa === 0) return;
    const value = a.min + i;
    win += pa * B.atMost(value - 1);
    loss += pa * B.atLeast(value + 1);
    const tieIndex = value - b.min;
    if (tieIndex >= 0 && tieIndex < b.probabilities.length)
      tie += pa * b.probabilities[tieIndex];
  });
  const [meanA, varianceA] = moments(a);
  const [meanB, varianceB] = moments(b);
  return {
    win: clampProbability(win),
    tie: clampProbability(tie),
    loss: clampProbability(loss),
    mean: meanA - meanB,
    standardDeviation: Math.sqrt(Math.max(0, varianceA + varianceB)),
  };
}

/** The distribution of −X: the same chances, mirrored. */
export function negate(distribution: Distribution): Distribution {
  return {
    min: -maxValue(distribution),
    probabilities: [...distribution.probabilities].reverse(),
  };
}

/** The exact distribution of the margin A − B: A convolved with −B. */
export function difference(a: Distribution, b: Distribution): Distribution {
  return convolve(a, negate(b));
}

/** One bar of the margin's chart: its range of margins, its chance, and the part of it where A wins (margin > 0). */
export interface MarginBar {
  readonly bin: Bin;
  readonly probability: number;
  readonly win: number;
}

/** Up to this many products |A| · |B|, the margin is convolved in full (22d100 against 20d20: about 830,000). */
export const DIRECT_MARGIN_WORK = 2_000_000;

/** The margin's chart: a bar per margin, or round ranges of margins for wide pools, as binsFor draws a total. */
export function marginBars(a: Distribution, b: Distribution): MarginBar[] {
  if (a.probabilities.length * b.probabilities.length > DIRECT_MARGIN_WORK)
    return marginBarsFromSums(a, b);
  const margin = difference(a, b);
  const p = margin.probabilities;
  return binsFor(margin).map((bin) => {
    let probability = 0;
    let win = 0;
    for (let x = bin.from; x <= bin.to; x++) {
      probability += p[x - margin.min];
      if (x > 0) win += p[x - margin.min];
    }
    return { bin, probability, win };
  });
}

/**
 * The same bars without writing the margin out: P(A − B ≤ d) = Σₐ P(A = a) · P(B ≥ a − d) costs one pass over A, so
 * the likely range is found by bisection and each bar's chance from the sums at its edges. 100d100 against 100d100
 * needs about seventy passes over 9,901 totals instead of 98 million products.
 */
export function marginBarsFromSums(
  a: Distribution,
  b: Distribution,
): MarginBar[] {
  const B = cumulative(b);
  const pa = a.probabilities;
  /** P(A − B ≤ d). */
  const atMost = (d: number) => {
    let total = 0;
    for (let i = 0; i < pa.length; i++)
      // Stryker disable next-line ConditionalExpression: a value of A that cannot come up adds 0; skipping it only saves the work.
      if (pa[i] !== 0) total += pa[i] * B.atLeast(a.min + i - d);
    return total;
  };
  /** P(A − B ≥ d), summed so a tiny upper tail keeps its precision. */
  const atLeast = (d: number) => {
    let total = 0;
    for (let i = 0; i < pa.length; i++)
      // Stryker disable next-line ConditionalExpression: a value of A that cannot come up adds 0; skipping it only saves the work.
      if (pa[i] !== 0) total += pa[i] * B.atMost(a.min + i - d);
    return total;
  };
  /** P(A − B = d), exactly 0 for a margin that cannot come up. */
  const equal = (d: number) => {
    let total = 0;
    for (let i = 0; i < pa.length; i++) {
      const j = a.min + i - d - b.min;
      if (
        // Stryker disable next-line ConditionalExpression: a value of A that cannot come up adds 0; skipping it only saves the work.
        pa[i] !== 0 &&
        j >= 0 &&
        j < b.probabilities.length
      )
        total += pa[i] * b.probabilities[j];
    }
    return total;
  };
  const min = a.min - maxValue(b);
  const max = maxValue(a) - b.min;
  // The smallest d with P(≤ d) ≥ TAIL and the largest with P(≥ d) ≥ TAIL, as likelyRange finds them.
  let lo = min;
  let hi = max;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    // Stryker disable next-line EqualityOperator: a tail lands exactly on TAIL_PROBABILITY only by chance.
    if (atMost(mid) >= TAIL_PROBABILITY) hi = mid;
    else lo = mid + 1;
  }
  const low = lo;
  lo = min;
  hi = max;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    // Stryker disable next-line EqualityOperator: a tail lands exactly on TAIL_PROBABILITY only by chance.
    if (atLeast(mid) >= TAIL_PROBABILITY) lo = mid;
    else hi = mid - 1;
  }
  const high = lo;
  const { bins, width } = layoutBins(min, max, low, high);
  const range = (from: number, to: number) =>
    from === to
      ? equal(from)
      : // Stryker disable next-line ConditionalExpression: below the smallest margin atMost is exactly 0, so the difference is atMost(to) all the same.
        from === min
        ? atMost(to)
        : to === max
          ? atLeast(from)
          : atMost(to) - atMost(from - 1);
  return bins
    .map((bin) => ({
      bin,
      probability: Math.max(0, range(bin.from, bin.to)),
      // Stryker disable next-line ConditionalExpression,EqualityOperator: a bar at 0 or below asks for the range from 1 to its end, which is empty, and Math.max makes that 0 too.
      win: bin.to <= 0 ? 0 : Math.max(0, range(Math.max(bin.from, 1), bin.to)),
    }))
    .filter((bar) => (width > 1 && !bar.bin.tail) || bar.probability > 0);
}

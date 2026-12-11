import { maxValue, type Distribution } from './distribution';

/**
 * A range of totals drawn as one bar: `from` to `to`, both included. `tail` marks the open-ended first or last bin that
 * gathers the far ends, where all of the totals together have less than TAIL_PROBABILITY of a chance.
 */
export interface Bin {
  readonly from: number;
  readonly to: number;
  readonly tail?: 'low' | 'high';
}

/** Up to this many totals in the likely range, every total gets its own bar (2d6, 3d6, 1d20, 2d20). */
export const PER_VALUE_MAX = 40;
/** Otherwise the likely range is cut into at most this many bars of equal, round width. */
export const MAX_BINS = 24;
/** Totals this unlikely at either end, together, go into a tail bin instead of stretching the chart. */
export const TAIL_PROBABILITY = 1e-4;

/** Round bin widths, 1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, …, up to the first one at least `upTo`. */
export function niceWidths(upTo: number): number[] {
  const widths: number[] = [];
  for (let magnitude = 1; ; magnitude *= 10) {
    for (const factor of magnitude >= 10 ? [1, 2, 2.5, 5] : [1, 2, 5]) {
      widths.push(factor * magnitude);
      if (factor * magnitude >= upTo) return widths;
    }
  }
}

/** The likely range: the smallest total with P(X ≤ x) ≥ TAIL and the largest with P(X ≥ x) ≥ TAIL. */
export function likelyRange(distribution: Distribution): [number, number] {
  const p = distribution.probabilities;
  let low = 0;
  let below = p[0];
  while (below < TAIL_PROBABILITY) below += p[++low];
  let high = p.length - 1;
  let above = p[high];
  while (above < TAIL_PROBABILITY) above += p[--high];
  return [distribution.min + low, distribution.min + high];
}

/**
 * The bars a distribution is drawn with: one per possible total when the likely range is small, otherwise round ranges
 * ("1,300–1,349") over the likely range, plus a tail bin at each end that has any totals left. A wide pool such as
 * 5d6+22d100+20d20 has 2,584 possible totals; one bar each is unreadable, and each single total has under 0.3 %.
 */
export function binsFor(distribution: Distribution): Bin[] {
  const [low, high] = likelyRange(distribution);
  const { bins, width } = layoutBins(
    distribution.min,
    maxValue(distribution),
    low,
    high,
  );
  // Totals that cannot come up get no bar of their own (2d[1,10] has no 3), nor does an empty tail; ranges all stay.
  return bins.filter(
    (bin) => (width > 1 && !bin.tail) || binProbability(distribution, bin) > 0,
  );
}

/**
 * The bars for values from `min` to `max` whose likely range is `low` to `high`, before any are left out: a bar per
 * value, or round ranges, plus the tail bins. Shared by binsFor and by distributions that are never written out in
 * full (the margin of two big pools, versus.ts).
 */
export function layoutBins(
  min: number,
  max: number,
  low: number,
  high: number,
): { readonly bins: Bin[]; readonly width: number } {
  const span = high - low + 1;
  // From the smallest total when nothing is cut off below (1d100: 1–5, 6–10, …), else from a round number.
  const startFor = (w: number) => (low === min ? min : Math.floor(low / w) * w);
  let width = 1;
  if (span > PER_VALUE_MAX) {
    // The narrowest round width that fits; the last one (≥ span) always does.
    const widths = niceWidths(span);
    let index = 0;
    while (
      Math.ceil((high - startFor(widths[index]) + 1) / widths[index]) > MAX_BINS
    )
      index++;
    width = widths[index];
  }
  const start = startFor(width);
  const bins: Bin[] = [];
  // Stryker disable next-line ConditionalExpression,EqualityOperator: a low tail from min to start − 1 ≤ min − 1 is empty, has probability 0 and is filtered out below.
  if (start > min) bins.push({ from: min, to: start - 1, tail: 'low' });
  for (let from = start; from <= high; from += width) {
    bins.push({
      from: Math.max(from, min),
      to: Math.min(from + width - 1, max),
    });
  }
  const last = bins[bins.length - 1].to;
  // Stryker disable next-line ConditionalExpression,EqualityOperator: a high tail from max + 1 to max is empty, has probability 0 and is filtered out below.
  if (last < max) bins.push({ from: last + 1, to: max, tail: 'high' });
  return { bins, width };
}

/** P(from ≤ X ≤ to). */
export function binProbability(distribution: Distribution, bin: Bin): number {
  return distribution.probabilities
    .slice(
      Math.max(0, bin.from - distribution.min),
      Math.max(0, bin.to - distribution.min + 1),
    )
    .reduce((total, p) => total + p, 0);
}

/** The index of the bin a total falls into, or −1 outside them all. */
export function binIndex(bins: readonly Bin[], value: number): number {
  return bins.findIndex((bin) => value >= bin.from && value <= bin.to);
}

export interface BinFrequency {
  readonly bin: Bin;
  readonly count: number;
  readonly expected: number;
}

/** How many totals fell into each bin, next to how many were to be expected: n · P(bin). */
export function binnedFrequencies(
  totals: readonly number[],
  distribution: Distribution,
  bins: readonly Bin[],
): BinFrequency[] {
  const counts = bins.map(() => 0);
  for (const total of totals) {
    const index = binIndex(bins, total);
    // Stryker disable next-line ConditionalExpression: counts[−1] is no bin's count; the check keeps the array clean.
    if (index >= 0) counts[index]++;
  }
  return bins.map((bin, index) => ({
    bin,
    count: counts[index],
    expected: binProbability(distribution, bin) * totals.length,
  }));
}

// A pool's fingerprint: the shape of its total's distribution in a handful of exact figures, and the curves that lay
// two or three pools over each other.

import { likelyRange, niceWidths, type Bin } from './bins';
import { maxValue, outcomes, type Distribution } from './distribution';

/** The percentiles the fingerprint lists: 5 %, 10 %, …, 95 %. */
export const PERCENTILES: readonly number[] = Array.from(
  { length: 19 },
  (_, index) => (index + 1) / 20,
);

/** Two chances this close, relative to the larger, are the same chance computed along different paths (3d6's 10 and 11). */
export const MODE_TOLERANCE = 1e-9;

export interface Fingerprint {
  /** μ = Σ x · P(X = x). */
  readonly mean: number;
  /** σ² = Σ (x − μ)² · P(X = x). */
  readonly variance: number;
  readonly standardDeviation: number;
  /** γ₁ = E[(X − μ)³] / σ³; none when only one total can come up, as there is no spread to scale by. */
  readonly skewness?: number;
  /** γ₂ = E[(X − μ)⁴] / σ⁴ − 3, so a normal distribution has 0; none for a single possible total. */
  readonly excessKurtosis?: number;
  /** H = −Σ P(X = x) · log₂ P(X = x), in bits. */
  readonly entropy: number;
  /** The most likely totals, ascending; several when they tie (1d6 has six). */
  readonly modes: readonly number[];
  readonly median: number;
  /** The value of each of PERCENTILES, in the same order. */
  readonly percentiles: readonly number[];
}

/**
 * The p-th percentile: the smallest x with P(X ≤ x) ≥ p, the median's definition (summarize) for any p in (0, 1].
 * A hair of tolerance, as there: 1d2's P(X ≤ 1) is ½ but a sum of chances may land a rounding error below it.
 */
export function percentile(distribution: Distribution, p: number): number {
  const chances = distribution.probabilities;
  let index = 0;
  let below = chances[0];
  // The chances add up to 1, so the running sum reaches any p ≤ 1 by the last total.
  while (below < p - 1e-12) below += chances[++index];
  return distribution.min + index;
}

/** The most likely totals: every one within MODE_TOLERANCE of the largest chance. */
export function modes(distribution: Distribution): number[] {
  // A loop rather than Math.max(...): 100d1000 has 99,901 totals, too many arguments for some engines.
  const top = distribution.probabilities.reduce((a, b) => Math.max(a, b));
  return outcomes(distribution)
    .filter(({ probability }) => probability >= top * (1 - MODE_TOLERANCE))
    .map(({ value }) => value);
}

/** Ascending values gathered into runs of consecutive ones, so 1d20's twenty modes read "1–20". */
export function runs(values: readonly number[]): Bin[] {
  const result: { from: number; to: number }[] = [];
  for (const value of values) {
    const last = result.at(-1);
    if (last && value === last.to + 1) last.to = value;
    else result.push({ from: value, to: value });
  }
  return result;
}

/** Every figure of the fingerprint, from the exact distribution: two passes over the possible totals. */
export function fingerprint(distribution: Distribution): Fingerprint {
  const possible = outcomes(distribution);
  let mean = 0;
  let entropy = 0;
  for (const { value, probability } of possible) {
    mean += value * probability;
    entropy -= probability * Math.log2(probability);
  }
  let m2 = 0;
  let m3 = 0;
  let m4 = 0;
  for (const { value, probability } of possible) {
    const d = value - mean;
    m2 += d * d * probability;
    m3 += d * d * d * probability;
    m4 += d * d * d * d * probability;
  }
  // A sum of squares times chances: never below 0, so unlike a difference of moments it needs no clamp.
  const variance = m2;
  // A single possible total has no spread: skewness and kurtosis divide by σ = 0 and mean nothing.
  const spread = possible.length > 1;
  return {
    mean,
    variance,
    standardDeviation: Math.sqrt(variance),
    skewness: spread ? m3 / variance ** 1.5 : undefined,
    excessKurtosis: spread ? m4 / variance ** 2 - 3 : undefined,
    entropy,
    modes: modes(distribution),
    median: percentile(distribution, 0.5),
    percentiles: PERCENTILES.map((p) => percentile(distribution, p)),
  };
}

/** Up to this many totals in the shared likely range, the overlay has a point per total. */
export const OVERLAY_PER_VALUE_MAX = 120;
/** Otherwise the range is cut into at most this many round ranges, a point each. */
export const OVERLAY_MAX_POINTS = 60;

export interface Overlay {
  /** The ranges of totals the points stand for, shared by every pool; one total each for a narrow range. */
  readonly bins: readonly Bin[];
  /**
   * Per pool, per bin, the average chance of a total in it: P(from ≤ X ≤ to) / (to − from + 1), so a pool spread
   * over ranges reads on the same scale as P(X = x). Undefined where the bin lies outside the totals the pool can roll.
   */
  readonly curves: readonly (readonly (number | undefined)[])[];
}

/**
 * The distributions of several pools on one axis: their likely ranges joined (each cut where its tails hold under
 * TAIL_PROBABILITY, as binsFor does) and split into round ranges of one width, so 3d6 and 5d6+22d100+20d20 share a
 * chart without one of them being a spike.
 */
export function overlay(distributions: readonly Distribution[]): Overlay {
  const ranges = distributions.map(likelyRange);
  const low = Math.min(...ranges.map(([from]) => from));
  const high = Math.max(...ranges.map(([, to]) => to));
  const span = high - low + 1;
  const startFor = (width: number) => Math.floor(low / width) * width;
  let width = 1;
  if (span > OVERLAY_PER_VALUE_MAX) {
    // The narrowest round width that fits; the last one (≥ span) always does.
    const widths = niceWidths(span);
    let index = 0;
    while (
      Math.ceil((high - startFor(widths[index]) + 1) / widths[index]) >
      OVERLAY_MAX_POINTS
    )
      index++;
    width = widths[index];
  }
  const bins: Bin[] = [];
  for (let from = startFor(width); from <= high; from += width)
    bins.push({ from, to: from + width - 1 });
  const curves = distributions.map((distribution) => {
    const top = maxValue(distribution);
    return bins.map((bin) => {
      if (bin.to < distribution.min || bin.from > top) return undefined;
      let total = 0;
      const last = Math.min(bin.to, top);
      for (let x = Math.max(bin.from, distribution.min); x <= last; x++)
        total += distribution.probabilities[x - distribution.min];
      return total / width;
    });
  });
  return { bins, curves };
}

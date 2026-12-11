// Comparing dice without over-claiming: every ranking carries intervals, and a leader is only named when it is clear.
import { LAB_ALPHA } from './sequential';

/** The prior variance scale of the luck interval, in rolls: the interval is tightest around this many rolls. */
export const LUCK_TUNING_ROLLS = 100;

export interface Interval {
  readonly estimate: number;
  readonly lower: number;
  readonly upper: number;
}

/**
 * The average luck of a numeric die – each face standardised against the die, (v − μ)/σ, so 0 is average and +0.3
 * is 0.3 standard deviations above it – with an anytime-valid confidence sequence. A die's standardised faces lie in
 * a known range, so they are sub-Gaussian with proxy s = range/2 whatever the die's true bias (Hoeffding), and
 * Robbins' normal mixture boundary applies (Robbins 1970; Howard, Ramdas, McAuliffe & Sekhon 2021, Annals of Statistics 49(2)):
 * |Sₙ| < √(2(V + ρ) ln(√((V + ρ)/ρ) / α)) with V = n s², ρ = LUCK_TUNING_ROLLS · s².
 * Undefined for symbol dice, dice whose faces are all alike, or no rolls.
 */
export function luckInterval(
  faces: readonly (number | string)[],
  faceIndices: readonly number[],
  alpha = LAB_ALPHA,
): Interval | undefined {
  if (faceIndices.length === 0) return undefined;
  if (!faces.every((face) => typeof face === 'number')) return undefined;
  const values: readonly number[] = faces;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const sd = Math.sqrt(
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length,
  );
  if (sd === 0) return undefined;
  const n = faceIndices.length;
  const sum = faceIndices.reduce(
    (total, index) => total + (values[index] - mean) / sd,
    0,
  );
  const proxy = (Math.max(...values) - Math.min(...values)) / sd / 2;
  const variance = n * proxy * proxy;
  const rho = LUCK_TUNING_ROLLS * proxy * proxy;
  const half =
    Math.sqrt(
      2 *
        (variance + rho) *
        Math.log(Math.sqrt((variance + rho) / rho) / alpha),
    ) / n;
  const estimate = sum / n;
  return { estimate, lower: estimate - half, upper: estimate + half };
}

export interface Ranked<T> {
  readonly item: T;
  readonly interval: Interval;
  /** 1-based place by the estimate. */
  readonly place: number;
  /** Its interval overlaps the leader's: it could still be the best. */
  readonly contender: boolean;
}

export interface Ranking<T> {
  readonly ranked: readonly Ranked<T>[];
  /** The leader's interval clears every other one: it is the best with the stated confidence. */
  readonly clear: boolean;
}

/**
 * Ranks by the estimate (`better` says which end wins) and marks which entries the data cannot yet separate from the
 * leader. Intervals that overlap mean "can't tell yet", however different the estimates look.
 */
export function rankWithUncertainty<T>(
  entries: readonly { readonly item: T; readonly interval: Interval }[],
  better: 'lower' | 'higher',
): Ranking<T> {
  const sign = better === 'lower' ? 1 : -1;
  const sorted = [...entries].sort(
    (a, b) => sign * (a.interval.estimate - b.interval.estimate),
  );
  const leader = sorted[0]?.interval;
  const overlaps = (interval: Interval) =>
    // Stryker disable next-line ConditionalExpression: with no entries there is none to compare with the leader.
    leader !== undefined &&
    interval.lower <= leader.upper &&
    interval.upper >= leader.lower;
  const ranked = sorted.map((entry, index) => ({
    ...entry,
    place: index + 1,
    // The leader overlaps itself.
    contender: overlaps(entry.interval),
  }));
  return {
    ranked,
    clear: ranked.length > 1 && ranked.filter((r) => r.contender).length === 1,
  };
}

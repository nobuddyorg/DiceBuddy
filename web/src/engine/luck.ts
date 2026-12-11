import {
  probabilityAtMost,
  probabilityEqual,
  summarize,
  type Distribution,
} from './distribution';
import { normalCdf, normalQuantile } from './normal';

/** A rolled total together with the distribution it was rolled from. */
export interface ScoredRoll {
  readonly total: number;
  readonly distribution: Distribution;
}

/**
 * The mid-percentile of a total: P(X < x) + ½·P(X = x). Averaged over all possible rolls it is exactly ½,
 * so "luckier than half" means what it says, for any pool.
 */
export function midPercentile(
  distribution: Distribution,
  total: number,
): number {
  return (
    probabilityAtMost(distribution, total - 1) +
    probabilityEqual(distribution, total) / 2
  );
}

export interface RollLuck {
  readonly percentile: number;
  /** The percentile on the standard normal scale, Φ⁻¹(percentile): what rolls of different pools are combined in. */
  readonly z: number;
  readonly expected: number;
  /** total − expected, in points: the dice's own unit. */
  readonly deviation: number;
  readonly variance: number;
  /** deviation / σ of this roll's pool: in standard deviations, so pools of any size compare. 0 when the pool cannot vary. */
  readonly standardised: number;
}

export function rollLuck(roll: ScoredRoll): RollLuck {
  const summary = summarize(roll.distribution);
  const percentile = midPercentile(roll.distribution, roll.total);
  const deviation = roll.total - summary.mean;
  return {
    percentile,
    z: normalQuantile(percentile),
    expected: summary.mean,
    deviation,
    variance: summary.variance,
    standardised:
      summary.standardDeviation > 0 ? deviation / summary.standardDeviation : 0,
  };
}

export interface SessionLuck {
  readonly rolls: number;
  /** The mean of (total − expected total) per roll, in points. */
  readonly averageDeviation: number;
  /**
   * The mean of (total − expected total) / σ per roll, each roll divided by its own pool's standard deviation: the
   * same deviation in standard deviations. 8.9 points above on a pool with σ ≈ 138 is 0.06 here; on 2d6 (σ ≈ 2.4) 3.7.
   */
  readonly averageStandardised: number;
  /** Stouffer's combination Z = Σzᵢ / √n of the per-roll scores. */
  readonly z: number;
  /** Φ(Z): the share of possible sessions with the same pools that went worse than this one. */
  readonly percentile: number;
}

/** Combines the luck of rolls of different pools into one figure; zero rolls are neutral (50 %). */
export function sessionLuck(rolls: readonly ScoredRoll[]): SessionLuck {
  if (rolls.length === 0)
    return {
      rolls: 0,
      averageDeviation: 0,
      averageStandardised: 0,
      z: 0,
      percentile: 0.5,
    };
  const lucks = rolls.map(rollLuck);
  const z =
    lucks.reduce((sum, luck) => sum + luck.z, 0) / Math.sqrt(lucks.length);
  return {
    rolls: rolls.length,
    averageDeviation:
      lucks.reduce((sum, luck) => sum + luck.deviation, 0) / lucks.length,
    averageStandardised:
      lucks.reduce((sum, luck) => sum + luck.standardised, 0) / lucks.length,
    z,
    percentile: normalCdf(z),
  };
}

export interface CurvePoint {
  readonly index: number;
  /** Σ (totalᵢ − expectedᵢ) up to and including this roll, in points (not standard deviations). */
  readonly cumulativeDeviation: number;
  /** √Σ varianceᵢ, in points: one standard deviation of the cumulative deviation under pure chance. */
  readonly standardDeviation: number;
}

/** The luck curve: cumulative deviation from expectation in points, roll by roll, with the spread chance alone would give. */
export function luckCurve(rolls: readonly ScoredRoll[]): CurvePoint[] {
  let deviation = 0;
  let variance = 0;
  return rolls.map((roll, index) => {
    const luck = rollLuck(roll);
    deviation += luck.deviation;
    variance += luck.variance;
    return {
      index: index + 1,
      cumulativeDeviation: deviation,
      standardDeviation: Math.sqrt(variance),
    };
  });
}

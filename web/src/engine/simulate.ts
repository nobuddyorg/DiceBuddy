import type { Pool } from './dice';
import { maxValue, type Distribution } from './distribution';
import { rollPool, rollTotal, type RandomSource } from './random';

/** A running tally of simulated totals: counts per value, and how far the relative frequencies are from the exact ones. */
export interface Tally {
  readonly rolls: number;
  readonly counts: readonly number[];
}

export function emptyTally(distribution: Distribution): Tally {
  return {
    rolls: 0,
    counts: new Array<number>(distribution.probabilities.length).fill(0),
  };
}

/** Rolls the pool `steps` more times into the tally. */
export function simulate(
  tally: Tally,
  pool: Pool,
  distribution: Distribution,
  source: RandomSource,
  steps: number,
): Tally {
  const counts = [...tally.counts];
  for (let step = 0; step < steps; step++) {
    const total = rollTotal(pool, rollPool(pool, source));
    if (total >= distribution.min && total <= maxValue(distribution))
      counts[total - distribution.min]++;
  }
  return { rolls: tally.rolls + steps, counts };
}

/** Total variation distance: half the sum of |relative frequency − probability|, from 0 (identical) to 1. */
export function deviation(tally: Tally, distribution: Distribution): number {
  if (tally.rolls === 0) return 1;
  return (
    distribution.probabilities.reduce(
      (sum, probability, index) =>
        sum + Math.abs(tally.counts[index] / tally.rolls - probability),
      0,
    ) / 2
  );
}

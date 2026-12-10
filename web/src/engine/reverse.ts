import { standardDie, STANDARD_SIDES, type Pool } from './dice';
import {
  numericSumDistribution,
  probabilityAtLeast,
  probabilityAtMost,
  probabilityEqual,
  type Distribution,
} from './distribution';

export type SumComparison = 'exactly' | 'atLeast' | 'atMost';

export interface SumCondition {
  readonly comparison: SumComparison;
  readonly value: number;
}

export function sumProbability(
  distribution: Distribution,
  condition: SumCondition,
): number {
  if (condition.comparison === 'exactly')
    return probabilityEqual(distribution, condition.value);
  if (condition.comparison === 'atLeast')
    return probabilityAtLeast(distribution, condition.value);
  return probabilityAtMost(distribution, condition.value);
}

export interface Candidate {
  readonly pool: Pool;
  readonly probability: number;
  readonly dice: number;
}

export const REVERSE_MAX_DICE = 10;

/** Every pool of one or two kinds of standard dice (d4 to d20), 1 to 10 dice in all. */
export function candidatePools(maxDice = REVERSE_MAX_DICE): Pool[] {
  const pools: Pool[] = [];
  STANDARD_SIDES.forEach((sides, index) => {
    for (let count = 1; count <= maxDice; count++) {
      pools.push({ entries: [{ die: standardDie(sides), count }] });
    }
    for (const otherSides of STANDARD_SIDES.slice(index + 1)) {
      // Stryker disable next-line EqualityOperator: at count = maxDice the inner loop adds nothing, as no other die fits.
      for (let count = 1; count < maxDice; count++) {
        for (let other = 1; count + other <= maxDice; other++) {
          pools.push({
            entries: [
              { die: standardDie(sides), count },
              { die: standardDie(otherSides), count: other },
            ],
          });
        }
      }
    }
  });
  return pools;
}

let candidates:
  { pool: Pool; distribution: Distribution; dice: number }[] | undefined;

/** Every candidate pool with its distribution, worked out once: each new condition then only sums probabilities. */
function candidateDistributions() {
  candidates ??= candidatePools().map((pool) => ({
    pool,
    distribution: numericSumDistribution(pool),
    dice: pool.entries.reduce((sum, entry) => sum + entry.count, 0),
  }));
  return candidates;
}

/** The pools whose chance of the condition comes closest to the target, fewer dice first on a tie. */
export function closestPools(
  condition: SumCondition,
  target: number,
  limit = 10,
): Candidate[] {
  return candidateDistributions()
    .map(({ pool, distribution, dice }) => ({
      pool,
      probability: sumProbability(distribution, condition),
      dice,
    }))
    .sort(
      (a, b) =>
        Math.abs(a.probability - target) - Math.abs(b.probability - target) ||
        a.dice - b.dice,
    )
    .slice(0, limit);
}

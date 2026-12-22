import { isNumericFace, poolSymbols, type Face, type Pool } from './dice';
import {
  countDistribution,
  probabilityAtLeast,
  probabilityAtMost,
  probabilityEqual,
  sumDistribution,
  type Distribution,
} from './distribution';
import { rollTotal } from './random';

/** How likely a total was: exactly it, it or more, it or less. */
export interface TotalOdds {
  readonly value: number;
  readonly exactly: number;
  readonly atLeast: number;
  readonly atMost: number;
}

export function totalOdds(
  distribution: Distribution,
  value: number,
): TotalOdds {
  return {
    value,
    exactly: probabilityEqual(distribution, value),
    atLeast: probabilityAtLeast(distribution, value),
    atMost: probabilityAtMost(distribution, value),
  };
}

/** The same three for how many dice showed a symbol. */
export interface SymbolOdds extends TotalOdds {
  readonly label: string;
}

export type RollOdds =
  | { readonly kind: 'sum'; readonly total: TotalOdds }
  | { readonly kind: 'symbols'; readonly symbols: readonly SymbolOdds[] };

/**
 * The odds of a rolled result: of the total (the signed faces and the modifier) for numeric pools, of each symbol's
 * count otherwise. A single die that shows a symbol (yes or no) has that one only: that it does not show the others
 * says nothing more.
 */
export function rollOdds(pool: Pool, faces: readonly Face[]): RollOdds {
  const sum = sumDistribution(pool);
  if (sum.kind === 'sum') {
    // Each face in pool order, taken away for the dice the pool takes away (1d20-1d4), and the modifier.
    const total = rollTotal(
      pool,
      faces.map((face) => ({ face })),
    );
    return { kind: 'sum', total: totalOdds(sum.distribution, total) };
  }
  const single = faces.length === 1 && !isNumericFace(faces[0]);
  const labels = poolSymbols(pool).filter(
    (label) => !single || label === faces[0],
  );
  return {
    kind: 'symbols',
    symbols: labels.map((label) => {
      const count = faces.filter((face) => face === label).length;
      return {
        label,
        ...totalOdds(countDistribution(pool, { kind: 'symbol', label }), count),
      };
    }),
  };
}

/** Results this unlikely or rarer are called out ("only 1 in 36 rolls"). */
export const RARE_THRESHOLD = 0.05;

/** The rarer tail of a result: the smaller of P(≥ x) and P(≤ x). A middle total is never rare, however unlikely exactly. */
export function tailProbability(odds: TotalOdds): number {
  return Math.min(odds.atLeast, odds.atMost);
}

/** "1 in N" for a probability, N rounded to a readable number. */
export function oneIn(probability: number): number {
  if (probability <= 0) return Infinity;
  const n = 1 / probability;
  // Stryker disable next-line EqualityOperator: at n = 10 both roundings give 10.
  if (n < 10) return Math.round(n * 10) / 10;
  // Stryker disable next-line EqualityOperator: at n = 1000 both roundings give 1000.
  if (n < 1000) return Math.round(n);
  const magnitude = 10 ** (Math.floor(Math.log10(n)) - 1);
  return Math.round(n / magnitude) * magnitude;
}

/** Whether a result is extreme enough to call out ("this or more comes up in only 1 of 54 rolls"), and which tail it is in. */
export function rarity(odds: TotalOdds): {
  readonly rare: boolean;
  readonly probability: number;
  readonly direction: 'high' | 'low';
} {
  const direction = odds.atLeast <= odds.atMost ? 'high' : 'low';
  const probability = tailProbability(odds);
  return { rare: probability <= RARE_THRESHOLD, probability, direction };
}

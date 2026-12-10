import { isNumericPool, type Pool } from '@/engine/dice';
import {
  countDistribution,
  maxValue,
  probabilityAtLeast,
  summarize,
  sumDistribution,
  type Distribution,
  type FaceCondition,
  type Summary,
} from '@/engine/distribution';
import { sumProbability, type SumComparison } from '@/engine/reverse';

export type Question =
  | {
      readonly kind: 'sum';
      readonly comparison: SumComparison;
      readonly value: number;
    }
  | {
      readonly kind: 'count';
      readonly atLeast: number;
      readonly condition: FaceCondition;
    };

export type Answer =
  | {
      readonly kind: 'answer';
      readonly probability: number;
      /** The distribution the question is about: of the total, or of how many dice meet the condition. */
      readonly distribution: Distribution;
      readonly summary: Summary;
      /** Whether a value of the distribution is inside the asked range. */
      readonly inRange: (value: number) => boolean;
    }
  | { readonly kind: 'symbols' };

/** Answers a sum or count question for a pool from the engine's exact distributions. */
export function answer(pool: Pool, question: Question): Answer {
  if (question.kind === 'sum') {
    const sum = sumDistribution(pool);
    if (sum.kind !== 'sum') return { kind: 'symbols' };
    const { comparison, value } = question;
    return {
      kind: 'answer',
      probability: sumProbability(sum.distribution, question),
      distribution: sum.distribution,
      summary: summarize(sum.distribution),
      inRange: (x) =>
        comparison === 'exactly'
          ? x === value
          : comparison === 'atLeast'
            ? x >= value
            : x <= value,
    };
  }
  const distribution = countDistribution(pool, question.condition);
  return {
    kind: 'answer',
    probability: probabilityAtLeast(distribution, question.atLeast),
    distribution,
    summary: summarize(distribution),
    inRange: (x) => x >= question.atLeast,
  };
}

/** A sensible starting value for a sum question: the pool's median, or 0 for symbol pools. */
export function defaultSumValue(pool: Pool): number {
  const sum = sumDistribution(pool);
  return sum.kind === 'sum' ? summarize(sum.distribution).median : 0;
}

export function distributionRange(
  distribution: Distribution,
): [number, number] {
  return [distribution.min, maxValue(distribution)];
}

export { isNumericPool };

import { binProbability, binsFor, type Bin } from '@/engine/bins';
import { isNumericPool, type Pool } from '@/engine/dice';
import {
  countDistribution,
  maxValue,
  probabilityAtLeast,
  summarize,
  type Distribution,
  type FaceCondition,
  type Summary,
} from '@/engine/distribution';
import { sumProbability, type SumComparison } from '@/engine/reverse';

import { cachedSumDistribution } from './rolls';

const summaries = new WeakMap<Distribution, Summary>();

/** A distribution's summary, worked out once per (cached) distribution: a wide pool has thousands of totals. */
function cachedSummary(distribution: Distribution): Summary {
  let summary = summaries.get(distribution);
  if (!summary) {
    summary = summarize(distribution);
    summaries.set(distribution, summary);
  }
  return summary;
}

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
    const distribution = cachedSumDistribution(pool);
    if (!distribution) return { kind: 'symbols' };
    const { comparison, value } = question;
    return {
      kind: 'answer',
      probability: sumProbability(distribution, question),
      distribution,
      summary: cachedSummary(distribution),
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
  const distribution = cachedSumDistribution(pool);
  return distribution ? cachedSummary(distribution).median : 0;
}

export function distributionRange(
  distribution: Distribution,
): [number, number] {
  return [distribution.min, maxValue(distribution)];
}

export interface ChartBar {
  readonly bin: Bin;
  readonly probability: number;
  /** The part of the bar's probability inside the asked range: all of it, none, or a share for a range cut by it. */
  readonly inRange: number;
}

/** The answer's distribution as chart bars: a bar per total, or per range of totals for a wide pool (see bins.ts). */
export function chartBars(
  reply: Extract<Answer, { kind: 'answer' }>,
): ChartBar[] {
  const { distribution } = reply;
  return binsFor(distribution).map((bin) => {
    let inRange = 0;
    for (let value = bin.from; value <= bin.to; value++) {
      if (reply.inRange(value))
        inRange += distribution.probabilities[value - distribution.min];
    }
    return { bin, probability: binProbability(distribution, bin), inRange };
  });
}

export { isNumericPool };

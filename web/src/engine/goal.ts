// Working backwards from a goal: how many dice of one kind it takes, and which total a pool reaches with a chance.

import { MAX_DICE, type Die } from './dice';
import { convolve, dieDistribution, type Distribution } from './distribution';
import { sumProbability, type SumCondition } from './reverse';

/** A chance counts as reached up to a rounding error: 1d2 reaches "≥ 2" with exactly 50 %, which floats may put a hair below. */
const TOLERANCE = 1e-12;

/** About this many multiplications at most for the dice-count search, so a phone answers on the next keystroke. */
export const GOAL_WORK = 50_000_000;

/**
 * The most dice of one kind the search tries: up to MAX_DICE, fewer for wide dice. Adding the k-th die costs about
 * k · span · (span + 1) multiplications (span: highest minus lowest face), so the search stops at the n that keeps the
 * sum over k ≤ n under GOAL_WORK: 100 for a d100, 10 for a d1000.
 */
export function goalCap(die: Die): number {
  const distribution = dieDistribution(die);
  const span = distribution.probabilities.length - 1;
  // Stryker disable next-line ConditionalExpression: a die of one value divides by 0 below, and the Infinity is capped at MAX_DICE all the same.
  if (span === 0) return MAX_DICE;
  const fit = Math.floor(Math.sqrt((2 * GOAL_WORK) / (span * (span + 1))));
  return Math.max(1, Math.min(MAX_DICE, fit));
}

export type FewestDice =
  | {
      readonly found: true;
      /** The fewest dice that meet the condition with at least the target chance. */
      readonly dice: number;
      readonly probability: number;
      /** The chance with one die fewer, for comparison; undefined for a single die. */
      readonly fewer?: number;
      readonly cap: number;
    }
  | {
      readonly found: false;
      readonly cap: number;
      /** The best chance any number of dice up to the cap gave, and how many gave it. */
      readonly best: number;
      readonly bestDice: number;
    };

/**
 * The fewest dice of one kind whose total meets `condition` with at least `target` chance ("how many d6 for ≥ 20 with
 * 90 %?"). Every count from 1 to the cap is tried in turn, exactly, adding one die at a time: with negative faces or an
 * "at most" condition more dice are not always better, so the first count that works is the answer. A flat `modifier`
 * (`d6+2`: how many d6, plus 2) is added to every total once, however many dice.
 */
export function fewestDice(
  die: Die,
  condition: SumCondition,
  target: number,
  cap = goalCap(die),
  modifier = 0,
): FewestDice {
  const single = dieDistribution(die);
  let total: Distribution = { ...single, min: single.min + modifier };
  let previous: number | undefined;
  let best = -1;
  let bestDice = 1;
  for (let dice = 1; dice <= cap; dice++) {
    if (dice > 1) total = convolve(total, single);
    const probability = sumProbability(total, condition);
    // Stryker disable next-line EqualityOperator: a chance lands exactly on the target less the tolerance only by chance.
    if (probability >= target - TOLERANCE)
      return { found: true, dice, probability, fewer: previous, cap };
    if (probability > best) {
      best = probability;
      bestDice = dice;
    }
    previous = probability;
  }
  return { found: false, cap, best, bestDice };
}

export type ReachDirection = 'atLeast' | 'atMost';

export interface Reach {
  /** The total: the highest reached with the chance (at least), or the lowest stayed under (at most). */
  readonly total: number;
  /** P(X ≥ total), or P(X ≤ total): at least the target chance. */
  readonly probability: number;
  /** The same one step further (total + 1, or total − 1): below the target chance; 0 past the last possible total. */
  readonly next: number;
}

/**
 * Which total a pool reaches with at least `target` chance: the highest T with P(X ≥ T) ≥ target ("with 90 %, 3d6
 * makes at least 7"), or for "at most" the lowest T with P(X ≤ T) ≥ target. Read off the tail sums, exactly.
 */
export function reachableTotal(
  distribution: Distribution,
  direction: ReachDirection,
  target: number,
): Reach {
  const p = distribution.probabilities;
  const last = p.length - 1;
  // A chance above 100 % is read as 100 %: the far end, which is reached for sure.
  const goal = Math.min(target, 1) - TOLERANCE;
  // The far end, P(X ≥ smallest possible) or P(X ≤ largest), is 1 exactly, not the rounded sum of every chance.
  const possible = p.flatMap((chance, index) => (chance > 0 ? [index] : []));
  const farEnd = direction === 'atLeast' ? possible[0] : possible.at(-1);
  let tail = 0;
  let found = { total: distribution.min, probability: 1, next: 0 };
  for (let step = 0; step <= last; step++) {
    const index = direction === 'atLeast' ? last - step : step;
    // Stryker disable next-line ConditionalExpression: a zero chance leaves the tail as it was, so the loop neither stops there nor keeps what it would set.
    if (p[index] === 0) continue;
    found = {
      total: distribution.min + index,
      probability: index === farEnd ? 1 : Math.min(1, tail + p[index]),
      next: tail,
    };
    tail += p[index];
    // Stryker disable next-line EqualityOperator: a tail lands exactly on the target less the tolerance only by chance.
    if (tail >= goal) break;
  }
  return found;
}

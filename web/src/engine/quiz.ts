import { standardDie, type Pool } from './dice';
import {
  countDistribution,
  dieDistribution,
  numericSumDistribution,
  probabilityAtLeast,
  probabilityEqual,
  summarize,
} from './distribution';
import { seededSource, uniformInt, type RandomSource } from './random';

/*
 * The odds quiz's questions. Each one is made from a single 32-bit seed, so a question is stored as its seed and the
 * answer given, and comes back the same after a reload, an export or on another device; the day's set comes from the
 * date the same way, so everyone gets the same five questions that day without anything leaving the device. Every
 * answer is the engine's exact figure, never a simulation.
 */

export const QUESTION_KINDS = ['compare', 'total', 'hits', 'fallacy'] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];

/** A total of a pool of equal standard dice: exactly a value, or at least it. */
export interface TotalEvent {
  readonly count: number;
  readonly sides: number;
  readonly value: number;
  readonly atLeast: boolean;
}

/** Which of two events is likelier: the first, the second, or neither. */
export const COMPARE_CHOICES = ['a', 'b', 'equal'] as const;
export type CompareChoice = (typeof COMPARE_CHOICES)[number];
/** After a long wait for a face, its chance on the next roll is higher than usual, the same, or lower. */
export const FALLACY_CHOICES = ['higher', 'same', 'lower'] as const;
export type FallacyChoice = (typeof FALLACY_CHOICES)[number];

interface Base {
  readonly seed: number;
}

/** "Which is likelier: 7 on 2d6 or 10 on 3d6?" – answered by picking one (or neither). */
export interface CompareQuestion extends Base {
  readonly kind: 'compare';
  readonly a: TotalEvent;
  readonly b: TotalEvent;
  readonly chanceA: number;
  readonly chanceB: number;
  readonly answer: CompareChoice;
}

/** "Chance of 10 or more on 3d6?" – answered with an estimate. */
export interface TotalQuestion extends Base {
  readonly kind: 'total';
  readonly event: TotalEvent;
  readonly chance: number;
}

/** "Chance of at least one 6 in four rolls?" – answered with an estimate. */
export interface HitsQuestion extends Base {
  readonly kind: 'hits';
  readonly sides: number;
  readonly face: number;
  readonly rolls: number;
  /** At least this many of the rolls show the face. */
  readonly hits: number;
  readonly chance: number;
}

/** "No 6 for 12 rolls: the chance of a 6 next?" – the gambler's fallacy, answered by picking higher, same or lower. */
export interface FallacyQuestion extends Base {
  readonly kind: 'fallacy';
  readonly sides: number;
  readonly face: number;
  readonly missing: number;
  readonly chance: number;
  readonly answer: 'same';
}

export type Question =
  CompareQuestion | TotalQuestion | HitsQuestion | FallacyQuestion;

/** Questions answered with an estimate between 0 and 1 rather than a choice. */
export function isEstimate(
  question: Question,
): question is TotalQuestion | HitsQuestion {
  return question.kind === 'total' || question.kind === 'hits';
}

/** The pools totals are asked about: few enough dice to have a feel for. */
export const TOTAL_POOLS: readonly (readonly [number, number])[] = [
  [1, 6],
  [2, 6],
  [3, 6],
  [4, 6],
  [2, 4],
  [3, 4],
  [1, 8],
  [2, 8],
  [3, 8],
  [1, 10],
  [2, 10],
  [1, 12],
  [2, 12],
  [1, 20],
  [2, 20],
];

/** The dice rolls of one face are asked about. */
export const HIT_SIDES = [4, 6, 8, 10, 12, 20] as const;

export function totalPool(event: Pick<TotalEvent, 'count' | 'sides'>): Pool {
  return { entries: [{ die: standardDie(event.sides), count: event.count }] };
}

/** P(the event): the engine's exact distribution of the total. */
export function eventChance(event: TotalEvent): number {
  const distribution = numericSumDistribution(totalPool(event));
  return event.atLeast
    ? probabilityAtLeast(distribution, event.value)
    : probabilityEqual(distribution, event.value);
}

/** A whole number from `low` to `high`, both included. */
function between(source: RandomSource, low: number, high: number): number {
  return low + uniformInt(source, high - low + 1);
}

function pick<T>(source: RandomSource, list: readonly T[]): T {
  return list[uniformInt(source, list.length)];
}

/**
 * A total to ask about: a pool and a value within 1.5 standard deviations of its average, where intuition has
 * something to work with (out at the edges everything is "almost never"). "Or more" is never asked of the lowest
 * total, which is certain.
 */
function totalEvent(source: RandomSource, atLeast: boolean): TotalEvent {
  const [count, sides] = pick(source, TOTAL_POOLS);
  const { mean, standardDeviation, min, max } = summarize(
    numericSumDistribution(totalPool({ count, sides })),
  );
  const low = Math.max(
    atLeast ? min + 1 : min,
    Math.ceil(mean - 1.5 * standardDeviation),
  );
  const high = Math.min(max, Math.floor(mean + 1.5 * standardDeviation));
  return { count, sides, value: between(source, low, high), atLeast };
}

/** Two chances are equal when they differ by less than rounding: 7 on 2d6 and 1 on 1d6 are both exactly ⅙. */
export const EQUAL_WITHIN = 1e-12;

function compareQuestion(seed: number, source: RandomSource): CompareQuestion {
  // Asked the same way on both sides: "exactly" against "exactly", "or more" against "or more".
  const atLeast = uniformInt(source, 2) === 1;
  const a = totalEvent(source, atLeast);
  let b = totalEvent(source, atLeast);
  // Two different pools: the same pool asked about two totals is a different (easier) question.
  while (b.count === a.count && b.sides === a.sides)
    b = totalEvent(source, atLeast);
  const chanceA = eventChance(a);
  const chanceB = eventChance(b);
  const answer =
    // Stryker disable next-line EqualityOperator: chances of dice totals never differ by exactly EQUAL_WITHIN.
    Math.abs(chanceA - chanceB) <= EQUAL_WITHIN
      ? 'equal'
      : // Stryker disable next-line EqualityOperator: equal chances were answered on the line above.
        chanceA > chanceB
        ? 'a'
        : 'b';
  return { kind: 'compare', seed, a, b, chanceA, chanceB, answer };
}

function totalQuestion(seed: number, source: RandomSource): TotalQuestion {
  const event = totalEvent(source, uniformInt(source, 2) === 1);
  return { kind: 'total', seed, event, chance: eventChance(event) };
}

function hitsQuestion(seed: number, source: RandomSource): HitsQuestion {
  const sides = pick(source, HIT_SIDES);
  const face = between(source, 1, sides);
  const rolls = between(source, 2, 12);
  const hits = rolls >= 4 ? between(source, 1, 2) : 1;
  const counts = countDistribution(
    { entries: [{ die: standardDie(sides), count: rolls }] },
    { kind: 'equals', value: face },
  );
  return {
    kind: 'hits',
    seed,
    sides,
    face,
    rolls,
    hits,
    chance: probabilityAtLeast(counts, hits),
  };
}

function fallacyQuestion(seed: number, source: RandomSource): FallacyQuestion {
  const sides = pick(source, HIT_SIDES);
  const face = between(source, 1, sides);
  const missing = between(source, 2 * sides, 4 * sides);
  // The die has no memory: the chance of the face is the die's, whatever came before.
  const chance = probabilityEqual(dieDistribution(standardDie(sides)), face);
  return {
    kind: 'fallacy',
    seed,
    sides,
    face,
    missing,
    chance,
    answer: 'same',
  };
}

/** How often each kind comes up in practice: the gambler's fallacy now and then, the others alike. */
const KIND_WEIGHTS: readonly QuestionKind[] = [
  'compare',
  'compare',
  'compare',
  'total',
  'total',
  'total',
  'hits',
  'hits',
  'hits',
  'fallacy',
];

/**
 * The question a seed makes. The seed always picks a kind first; `kind` overrides it (the day's set asks one of each),
 * so a stored seed with its kind gives back the same question either way.
 */
export function questionFromSeed(seed: number, kind?: QuestionKind): Question {
  const source = seededSource(seed);
  const picked = pick(source, KIND_WEIGHTS);
  const own = seed >>> 0;
  switch (kind ?? picked) {
    case 'compare':
      return compareQuestion(own, source);
    case 'total':
      return totalQuestion(own, source);
    case 'hits':
      return hitsQuestion(own, source);
    case 'fallacy':
      return fallacyQuestion(own, source);
  }
}

/** The day's set: one of each kind, the fourth left to the seed, and a second comparison to close. */
export const DAILY_KINDS: readonly (QuestionKind | undefined)[] = [
  'compare',
  'total',
  'hits',
  undefined,
  'compare',
];

/** A day as YYYY-MM-DD in the device's time zone: the day's set changes at local midnight. */
export function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** FNV-1a: a text as a 32-bit number, the same on every device. */
export function hashText(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/** The day's five questions, from the day alone: the same set for everyone that day, worked out on the device. */
export function dailyQuestions(day: string): Question[] {
  const source = seededSource(hashText(`dicebuddy-daily-${day}`));
  return DAILY_KINDS.map((kind) => questionFromSeed(source.nextUint32(), kind));
}

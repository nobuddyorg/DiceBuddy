import { probabilityEqual, type Distribution } from './distribution';

/**
 * Figures about single totals – the most and least frequent total, streaks of one total, droughts of one total – only
 * mean something when single totals come up often enough to repeat. With 5d6+22d100+20d20 even the likeliest total
 * has a 0.29 % chance: after a session every total came up 0 or 1 times against an expectation of "0", and the "most
 * frequent" one is just whichever came up. So they are shown only when the likeliest single total has at least this
 * chance (1d20: 5 %, 10d6: 7.3 %, 1d50: 2 %); otherwise frequencies are compared per range of totals (see bins.ts).
 */
export const PER_VALUE_MIN_PROBABILITY = 0.02;

/** Whether figures about single totals are meaningful for this distribution (see PER_VALUE_MIN_PROBABILITY). */
export function perValueMeaningful(distribution: Distribution): boolean {
  const likeliest = distribution.probabilities.reduce(
    (best, p) => Math.max(best, p),
    0,
  );
  // Stryker disable next-line EqualityOperator: no face probability is exactly 2 % − 10⁻¹², so >= and > agree.
  return likeliest >= PER_VALUE_MIN_PROBABILITY - 1e-12;
}

/** A result that keeps coming up: the same total several rolls in a row (of the same pool). */
export interface Streak {
  readonly value: number;
  readonly length: number;
  /** The index of the streak's first roll. */
  readonly start: number;
  /** P(this exact total, length times in a row) = pᵏ: "happens once in 1/pᵏ tries". */
  readonly probability: number;
}

/** The longest run of equal totals; ties go to the rarer run. Undefined for no rolls. */
export function longestStreak(
  totals: readonly number[],
  distribution: Distribution,
): Streak | undefined {
  let best: Streak | undefined;
  let start = 0;
  for (let index = 1; index <= totals.length; index++) {
    // Stryker disable next-line ConditionalExpression,EqualityOperator: past the end totals[index] is undefined and equals no total either.
    if (index < totals.length && totals[index] === totals[start]) continue;
    const length = index - start;
    const value = totals[start];
    const probability = probabilityEqual(distribution, value) ** length;
    if (
      !best ||
      length > best.length ||
      (length === best.length && probability < best.probability)
    ) {
      best = { value, length, start, probability };
    }
    start = index;
  }
  return best;
}

export interface Frequency {
  readonly value: number;
  readonly count: number;
  readonly expected: number;
}

/** How often each possible total came up, next to how often it was to be expected. */
export function frequencies(
  totals: readonly number[],
  distribution: Distribution,
): Frequency[] {
  const counts = new Map<number, number>();
  for (const total of totals) counts.set(total, (counts.get(total) ?? 0) + 1);
  return distribution.probabilities
    .map((probability, index) => {
      const value = distribution.min + index;
      return {
        value,
        count: counts.get(value) ?? 0,
        expected: probability * totals.length,
        probability,
      };
    })
    .filter((frequency) => frequency.probability > 0)
    .map(({ value, count, expected }) => ({ value, count, expected }));
}

/** The most and least frequent result (or range of results) relative to its expectation (observed − expected). */
export function extremes<
  T extends { readonly count: number; readonly expected: number },
>(list: readonly T[]): { readonly most: T; readonly least: T } | undefined {
  if (list.length === 0) return undefined;
  const surplus = (frequency: T) => frequency.count - frequency.expected;
  let most = list[0];
  let least = list[0];
  for (const frequency of list) {
    if (surplus(frequency) > surplus(most)) most = frequency;
    if (surplus(frequency) < surplus(least)) least = frequency;
  }
  return { most, least };
}

/** A result that has not come up for a while. */
export interface Drought {
  readonly value: number;
  /** How many rolls since it last came up (or since the first roll). */
  readonly missing: number;
  /** Its chance on any single roll, which the drought does not change. */
  readonly probability: number;
  /** (1 − p)ⁿ: how likely a drought this long was. */
  readonly droughtProbability: number;
}

/** The fallacy hint only speaks up for droughts at least this unlikely. */
export const DROUGHT_THRESHOLD = 0.1;
/** Results rarer than this are not expected to come up, so their absence is nothing to explain. */
export const DROUGHT_MIN_PROBABILITY = 0.05;

/** Every result, with how long it has been missing, the longest-missing (least likely drought) first. */
export function droughts(
  totals: readonly number[],
  distribution: Distribution,
): Drought[] {
  const lastSeen = new Map<number, number>();
  totals.forEach((total, index) => lastSeen.set(total, index));
  return distribution.probabilities
    .map((probability, index) => {
      const value = distribution.min + index;
      const seen = lastSeen.get(value);
      const missing =
        seen === undefined ? totals.length : totals.length - 1 - seen;
      return {
        value,
        missing,
        probability,
        droughtProbability: (1 - probability) ** missing,
      };
    })
    .filter((drought) => drought.probability > 0 && drought.missing > 0)
    .sort((a, b) => a.droughtProbability - b.droughtProbability);
}

/** The drought worth a gambler's-fallacy hint: likely enough a result, unlikely enough an absence. */
export function notableDrought(
  totals: readonly number[],
  distribution: Distribution,
): Drought | undefined {
  return droughts(totals, distribution).find(
    (drought) =>
      // Stryker disable next-line EqualityOperator: no face probability is exactly 5 % − 10⁻¹², so >= and > agree.
      drought.probability >= DROUGHT_MIN_PROBABILITY - 1e-12 &&
      // Stryker disable next-line EqualityOperator: (1 − p)ⁿ never lands on exactly 0.1 in floating point (1 − 0.9 is 0.0999…98).
      drought.droughtProbability <= DROUGHT_THRESHOLD,
  );
}

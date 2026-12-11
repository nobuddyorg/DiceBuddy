import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { longestRun, runProbability } from './runs';

/** Every outcome of the trials, weighed by its chance: the definition the chain has to match. */
function bruteForce(chances: readonly number[], length: number): number {
  let total = 0;
  for (let outcome = 0; outcome < 2 ** chances.length; outcome++) {
    const flags = chances.map((_, index) => ((outcome >> index) & 1) === 1);
    const weight = flags.reduce(
      (product, flag, index) =>
        product * (flag ? chances[index] : 1 - chances[index]),
      1,
    );
    if (longestRun(flags).length >= length) total += weight;
  }
  return total;
}

describe('longest run', () => {
  it('finds the first of the longest runs of true', () => {
    expect(longestRun([])).toEqual({ start: 0, length: 0 });
    expect(longestRun([false, false])).toEqual({ start: 0, length: 0 });
    expect(longestRun([true])).toEqual({ start: 0, length: 1 });
    expect(longestRun([false, true, true, false, true])).toEqual({
      start: 1,
      length: 2,
    });
    expect(longestRun([true, false, true, true, true])).toEqual({
      start: 2,
      length: 3,
    });
    expect(longestRun([true, true, false, true, true])).toEqual({
      start: 0,
      length: 2,
    });
  });

  it('matches a direct count for any flags', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { maxLength: 30 }), (flags) => {
        const run = longestRun(flags);
        expect(
          flags.slice(run.start, run.start + run.length).every(Boolean),
        ).toBe(true);
        // Nothing longer anywhere, and nothing as long earlier.
        for (let start = 0; start < flags.length; start++) {
          let length = 0;
          while (flags[start + length]) length++;
          expect(length).toBeLessThanOrEqual(run.length);
          if (start < run.start) expect(length).toBeLessThan(run.length);
        }
      }),
    );
  });
});

describe('run probability', () => {
  it('is certain for a run of no length and impossible for one longer than the trials', () => {
    expect(runProbability([], 0)).toBe(1);
    expect(runProbability([0.5], -1)).toBe(1);
    expect(runProbability([], 1)).toBe(0);
    expect(runProbability([1, 1], 3)).toBe(0);
  });

  it('is pⁿ for a run as long as the trials, and 1 − Π(1 − p) for a run of one', () => {
    expect(runProbability([0.5, 0.5, 0.5], 3)).toBeCloseTo(1 / 8, 15);
    expect(runProbability([0.2, 0.5, 0.25], 3)).toBeCloseTo(0.025, 15);
    expect(runProbability([0.2, 0.5, 0.25], 1)).toBeCloseTo(
      1 - 0.8 * 0.5 * 0.75,
      15,
    );
  });

  it('counts the overlapping places a run can start: more than pᵏ', () => {
    // A fair coin, ten tosses: 1 − (sequences without three heads in a row) / 2¹⁰ = 1 − 504/1024.
    const coins = new Array<number>(10).fill(0.5);
    expect(runProbability(coins, 3)).toBeCloseTo(520 / 1024, 15);
    expect(runProbability(coins, 3)).toBeGreaterThan(0.5 ** 3);
  });

  it('lets a trial that cannot succeed break every run', () => {
    expect(runProbability([1, 1, 0, 1, 1], 3)).toBe(0);
    expect(runProbability([1, 1, 0, 1, 1, 1], 3)).toBe(1);
    expect(runProbability([1, 1, 1], 3)).toBe(1);
  });

  it('keeps the digits of a tiny chance', () => {
    const chances = new Array<number>(20).fill(0.1);
    // Twenty tries at 10 % each, all twenty in a row: exactly 10⁻²⁰.
    expect(runProbability(chances, 20) / 1e-20).toBeCloseTo(1, 12);
  });

  it('agrees with every outcome counted one by one', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0, max: 1, noNaN: true }), {
          maxLength: 10,
        }),
        fc.integer({ min: 0, max: 11 }),
        (chances, length) => {
          expect(runProbability(chances, length)).toBeCloseTo(
            bruteForce(chances, length),
            12,
          );
        },
      ),
    );
  });

  it('agrees with a known closed form for a fair coin', () => {
    // No run of k heads in n tosses: Fibonacci-like counts; for k = 2 the count is F(n + 2).
    const fibonacci = [1, 1];
    for (let i = 2; i < 30; i++)
      fibonacci.push(fibonacci[i - 1] + fibonacci[i - 2]);
    for (let n = 1; n <= 25; n++) {
      const coins = new Array<number>(n).fill(0.5);
      expect(runProbability(coins, 2)).toBeCloseTo(
        1 - fibonacci[n + 1] / 2 ** n,
        14,
      );
    }
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { customDie, MAX_DICE, standardDie } from './dice';
import {
  numericSumDistribution,
  probabilityAtLeast,
  probabilityAtMost,
} from './distribution';
import { fewestDice, GOAL_WORK, goalCap, reachableTotal } from './goal';

const d6 = standardDie(6);
const sum = (sides: number, count: number) =>
  numericSumDistribution({ entries: [{ die: standardDie(sides), count }] });

describe('fewest dice', () => {
  it('caps the search by the width of the die', () => {
    expect(goalCap(d6)).toBe(MAX_DICE);
    expect(goalCap(standardDie(100))).toBe(MAX_DICE);
    // √(2 · 5·10⁷ / (999 · 1000)) = 10.005…
    expect(goalCap(standardDie(1000))).toBe(10);
    expect(goalCap(standardDie(300))).toBe(33);
    // √(2 · 5·10⁷ / (200 · 201)) = 49.87…
    expect(goalCap(standardDie(201))).toBe(49);
    expect(goalCap(customDie([0, 100_000]))).toBe(1);
    expect(goalCap(customDie([3]))).toBe(MAX_DICE);
    expect(GOAL_WORK).toBe(50_000_000);
  });

  it('finds 8d6 for a sum of 20 or more with 90 %', () => {
    const result = fewestDice(d6, { comparison: 'atLeast', value: 20 }, 0.9);
    expect(result).toEqual({
      found: true,
      dice: 8,
      probability: expect.closeTo(0.9611304012345679, 12) as number,
      fewer: expect.closeTo(0.8628365054869684, 12) as number,
      cap: MAX_DICE,
    });
  });

  it('adds a modifier once to every count of dice', () => {
    // d6+2 for 20 or more: the dice need 18, which 7d6 makes with 93.9 % (6d6 with 79.4 %).
    const result = fewestDice(
      d6,
      { comparison: 'atLeast', value: 20 },
      0.9,
      MAX_DICE,
      2,
    );
    const without = fewestDice(d6, { comparison: 'atLeast', value: 18 }, 0.9);
    expect(result).toEqual(without);
    expect(result).toMatchObject({ found: true, dice: 7 });
    // At most 3 with d6-2: one die shows 5 or less, five chances in six.
    expect(
      fewestDice(d6, { comparison: 'atMost', value: 3 }, 0.8, MAX_DICE, -2),
    ).toMatchObject({
      found: true,
      dice: 1,
      probability: expect.closeTo(5 / 6, 12) as number,
    });
  });

  it('finds the counts for other goals', () => {
    const dice = (value: number, target: number) => {
      const result = fewestDice(d6, { comparison: 'atLeast', value }, target);
      return result.found ? result.dice : undefined;
    };
    expect(dice(20, 0.5)).toBe(6);
    expect(dice(10, 0.5)).toBe(3);
    expect(dice(30, 0.99)).toBe(13);
    // One die already does it: nothing to compare with.
    const one = fewestDice(d6, { comparison: 'atLeast', value: 1 }, 1);
    expect(one).toMatchObject({ found: true, dice: 1 });
    expect(one.found && one.probability).toBeCloseTo(1, 15);
    expect(one.found && one.fewer).toBeUndefined();
  });

  it('counts a chance of exactly the target as reached', () => {
    // 1d2 ≥ 2: exactly 50 %.
    const result = fewestDice(
      standardDie(2),
      { comparison: 'atLeast', value: 2 },
      0.5,
    );
    expect(result).toMatchObject({ found: true, dice: 1 });
  });

  it('says so when no count up to the cap does it', () => {
    const result = fewestDice(
      d6,
      { comparison: 'atLeast', value: 61 },
      0.5,
      10,
    );
    expect(result).toEqual({
      found: false,
      cap: 10,
      best: 0,
      bestDice: 1,
    });
    // "At most 3": one die is best (50 %), more only make it worse.
    const fewer = fewestDice(d6, { comparison: 'atMost', value: 3 }, 0.9, 5);
    expect(fewer).toMatchObject({ found: false, cap: 5, bestDice: 1 });
    expect(fewer.found ? 0 : fewer.best).toBeCloseTo(0.5, 15);
  });

  it('takes the first count that works when more dice are not better', () => {
    // A die of −1 and 2: one die never sums to exactly 1, two do half the time (−1 + 2, 2 − 1).
    const die = customDie([-1, 2]);
    const result = fewestDice(die, { comparison: 'exactly', value: 1 }, 0.5);
    expect(result).toMatchObject({ found: true, dice: 2 });
    expect(result.found && result.probability).toBeCloseTo(0.5, 15);
  });

  it('agrees with the full distribution, and never needs fewer dice for a harder goal', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 12 }),
        fc.integer({ min: 1, max: 60 }),
        fc.double({ min: 0.01, max: 0.99, noNaN: true }),
        fc.integer({ min: 0, max: 10 }),
        fc.double({ min: 0, max: 0.2, noNaN: true }),
        (sides, value, target, more, extra) => {
          const die = standardDie(sides);
          const at = (v: number, t: number) =>
            fewestDice(die, { comparison: 'atLeast', value: v }, t, 40);
          const result = at(value, target);
          if (result.found) {
            const chance = probabilityAtLeast(sum(sides, result.dice), value);
            expect(result.probability).toBeCloseTo(chance, 12);
            expect(chance).toBeGreaterThanOrEqual(target - 1e-12);
            if (result.dice > 1)
              expect(
                probabilityAtLeast(sum(sides, result.dice - 1), value),
              ).toBeLessThan(target);
          }
          // Monotone: a higher total or a higher chance needs as many dice or more.
          const harder = at(value + more, Math.min(0.999, target + extra));
          if (harder.found) {
            expect(result.found).toBe(true);
            if (result.found)
              expect(harder.dice).toBeGreaterThanOrEqual(result.dice);
          }
        },
      ),
      { numRuns: 80 },
    );
  });
});

describe('the search up to the cap', () => {
  it('tries the cap itself', () => {
    // 1d6 ≥ 3: 4/6; 2d6: 35/36; only 3d6 makes it for sure.
    expect(
      fewestDice(d6, { comparison: 'atLeast', value: 3 }, 1, 3),
    ).toMatchObject({ found: true, dice: 3 });
  });
});

describe('reachable total', () => {
  const threeD6 = sum(6, 3);

  it('takes the ends from the totals that can come up, past zero chances at the edges', () => {
    // 0.1 + 0.2 + 0.7 adds up to a hair below 1; the far end is 1 exactly all the same.
    const padded = { min: 0, probabilities: [0, 0.1, 0.2, 0.7, 0] };
    expect(reachableTotal(padded, 'atLeast', 1)).toEqual({
      total: 1,
      probability: 1,
      next: 0.8999999999999999,
    });
    // Nothing can come up: the smallest total, for sure, as a fallback.
    expect(
      reachableTotal({ min: 3, probabilities: [0, 0] }, 'atLeast', 0.5),
    ).toEqual({ total: 3, probability: 1, next: 0 });
  });

  it('reads 3d6 off the tails', () => {
    expect(reachableTotal(threeD6, 'atLeast', 0.9)).toEqual({
      total: 7,
      probability: expect.closeTo(49 / 54, 14) as number,
      next: expect.closeTo(181 / 216, 14) as number,
    });
    expect(reachableTotal(threeD6, 'atLeast', 0.5).total).toBe(11);
    expect(reachableTotal(threeD6, 'atLeast', 0.99).total).toBe(4);
    expect(reachableTotal(threeD6, 'atLeast', 1)).toMatchObject({
      total: 3,
      probability: 1,
    });
    expect(reachableTotal(threeD6, 'atMost', 0.9)).toEqual({
      total: 14,
      probability: expect.closeTo(49 / 54, 14) as number,
      next: expect.closeTo(181 / 216, 14) as number,
    });
    expect(reachableTotal(threeD6, 'atMost', 0.5).total).toBe(10);
    expect(reachableTotal(threeD6, 'atMost', 1).total).toBe(18);
  });

  it('gives the far end for a tiny chance and skips totals that cannot come up', () => {
    expect(reachableTotal(threeD6, 'atLeast', 0.001)).toMatchObject({
      total: 18,
      next: 0,
    });
    expect(reachableTotal(threeD6, 'atLeast', 2).total).toBe(3);
    const gaps = numericSumDistribution({
      entries: [{ die: customDie([1, 10]), count: 1 }],
    });
    expect(reachableTotal(gaps, 'atLeast', 0.75)).toMatchObject({
      total: 1,
      probability: 1,
      next: 0.5,
    });
    expect(reachableTotal(gaps, 'atMost', 0.75)).toMatchObject({
      total: 10,
      probability: 1,
      next: 0.5,
    });
  });

  it('is the edge where the chance drops below the target, and moves the right way with it', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 20 }),
        fc.integer({ min: 1, max: 8 }),
        fc.double({ min: 0.001, max: 1, noNaN: true }),
        fc.double({ min: 0.001, max: 1, noNaN: true }),
        (sides, count, t1, t2) => {
          const distribution = sum(sides, count);
          const [low, high] = t1 <= t2 ? [t1, t2] : [t2, t1];
          const up = reachableTotal(distribution, 'atLeast', low);
          expect(up.probability).toBeCloseTo(
            probabilityAtLeast(distribution, up.total),
            12,
          );
          expect(up.probability).toBeGreaterThanOrEqual(low - 1e-12);
          expect(up.next).toBeLessThan(low);
          expect(
            reachableTotal(distribution, 'atLeast', high).total,
          ).toBeLessThanOrEqual(up.total);
          const down = reachableTotal(distribution, 'atMost', low);
          expect(down.probability).toBeCloseTo(
            probabilityAtMost(distribution, down.total),
            12,
          );
          expect(
            reachableTotal(distribution, 'atMost', high).total,
          ).toBeGreaterThanOrEqual(down.total);
        },
      ),
    );
  });
});

import { describe, expect, it } from 'vitest';

import { binnedFrequencies, binsFor } from './bins';
import { standardDie } from './dice';
import { numericSumDistribution } from './distribution';
import {
  droughts,
  extremes,
  frequencies,
  longestStreak,
  notableDrought,
  perValueMeaningful,
  DROUGHT_THRESHOLD,
  PER_VALUE_MIN_PROBABILITY,
} from './notable';

const d6 = numericSumDistribution({
  entries: [{ die: standardDie(6), count: 1 }],
});
const twoD6 = numericSumDistribution({
  entries: [{ die: standardDie(6), count: 2 }],
});

describe('streaks', () => {
  it('finds the longest run and its probability', () => {
    expect(longestStreak([], d6)).toBeUndefined();
    expect(longestStreak([1, 6, 6, 6, 2], d6)).toEqual({
      value: 6,
      length: 3,
      start: 1,
      probability: expect.closeTo(1 / 216, 12) as number,
    });
  });

  it('prefers the rarer run on a tie', () => {
    expect(longestStreak([7, 7, 2, 2], twoD6)).toMatchObject({
      value: 2,
      length: 2,
    });
    expect(longestStreak([2, 2, 7, 7], twoD6)).toMatchObject({
      value: 2,
      length: 2,
    });
  });
});

describe('frequencies', () => {
  it('counts results next to their expectation', () => {
    const list = frequencies([1, 1, 6], d6);
    expect(list).toHaveLength(6);
    expect(list[0]).toEqual({ value: 1, count: 2, expected: 0.5 });
    expect(extremes(list)).toEqual({ most: list[0], least: list[1] });
    expect(extremes([])).toBeUndefined();
    const later = frequencies([1, 6, 6], d6);
    expect(extremes(later)?.most.value).toBe(6);
  });
});

describe('droughts and the gambler’s fallacy trigger', () => {
  it('measures how long each result has been missing', () => {
    const list = droughts([1, 2, 3, 1], d6);
    expect(list.find((d) => d.value === 4)).toMatchObject({ missing: 4 });
    expect(list.find((d) => d.value === 2)).toMatchObject({ missing: 2 });
    expect(list.find((d) => d.value === 1)).toBeUndefined();
  });

  it('triggers for a 7 missing 14 rolls of 2d6, but not 12 rolls', () => {
    const fourteen = Array.from({ length: 14 }, (_, i) =>
      i % 2 === 0 ? 6 : 8,
    );
    expect(notableDrought(fourteen, twoD6)).toMatchObject({
      value: 7,
      missing: 14,
    });
    expect(notableDrought(fourteen.slice(0, 12), twoD6)).toBeUndefined();
    expect((5 / 6) ** 13).toBeLessThan(DROUGHT_THRESHOLD);
  });

  it('ignores results too rare to be expected', () => {
    // A 2 on 2d6 (1 in 36) missing 80 rolls is unremarkable to explain away; 7 came up recently.
    const totals = Array.from(
      { length: 80 },
      (_, i) => [7, 6, 8, 5, 9, 4, 10, 3, 11, 12][i % 10],
    );
    expect(notableDrought(totals, twoD6)).toBeUndefined();
  });
});

describe('when figures about single totals mean something', () => {
  const pool = (...entries: [sides: number, count: number][]) =>
    numericSumDistribution({
      entries: entries.map(([sides, count]) => ({
        die: standardDie(sides),
        count,
      })),
    });

  it('needs the likeliest single total to have at least 2 %', () => {
    expect(PER_VALUE_MIN_PROBABILITY).toBe(0.02);
    expect(perValueMeaningful(twoD6)).toBe(true);
    expect(perValueMeaningful(pool([20, 1]))).toBe(true);
    expect(perValueMeaningful(pool([6, 10]))).toBe(true);
    // Exactly at the threshold: every face of a d50 has 2 %.
    expect(perValueMeaningful(pool([50, 1]))).toBe(true);
    expect(perValueMeaningful(pool([100, 1]))).toBe(false);
    // The likeliest total of 5d6+22d100+20d20 has 0.29 %.
    expect(perValueMeaningful(pool([6, 5], [100, 22], [20, 20]))).toBe(false);
  });

  it('compares ranges of totals instead, with expectations that are not 0', () => {
    const bigSet = pool([6, 5], [100, 22], [20, 20]);
    const totals = [1414, 1290, 1347, 1301, 1385];
    const binned = binnedFrequencies(totals, bigSet, binsFor(bigSet));
    const extreme = extremes(binned);
    expect(extreme?.most.bin).toEqual({ from: 1300, to: 1349 });
    expect(extreme?.most.count).toBe(2);
    expect(extreme?.most.expected).toBeGreaterThan(0.5);
    expect(extreme?.least.count).toBe(0);
    expect(extreme?.least.expected).toBeGreaterThan(0.3);
  });
});

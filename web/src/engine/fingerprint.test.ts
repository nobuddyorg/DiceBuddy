import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { TAIL_PROBABILITY } from './bins';
import { customDie, standardDie, type Face } from './dice';
import {
  numericSumDistribution,
  summarize,
  type Distribution,
} from './distribution';
import {
  fingerprint,
  MODE_TOLERANCE,
  modes,
  overlay,
  OVERLAY_MAX_POINTS,
  OVERLAY_PER_VALUE_MAX,
  percentile,
  PERCENTILES,
  runs,
} from './fingerprint';

const sum = (...entries: [sides: number, count: number][]) =>
  numericSumDistribution({
    entries: entries.map(([sides, count]) => ({
      die: standardDie(sides),
      count,
    })),
  });

const uniform = (min: number, length: number): Distribution => ({
  min,
  probabilities: Array.from({ length }, () => 1 / length),
});

/** A random small pool as its dice: one to three kinds, standard or with free integer faces (negative ones too). */
const smallPool = fc.array(
  fc.record({
    faces: fc.oneof(
      fc.integer({ min: 1, max: 8 }).map((sides) => standardDie(sides).faces),
      fc.array(fc.integer({ min: -5, max: 9 }), {
        minLength: 1,
        maxLength: 5,
      }),
    ),
    count: fc.integer({ min: 1, max: 2 }),
  }),
  { minLength: 1, maxLength: 3 },
);

type Entries = readonly { faces: readonly Face[]; count: number }[];

const distributionOf = (entries: Entries) =>
  numericSumDistribution({
    entries: entries.map(({ faces, count }) => ({
      die: customDie(faces),
      count,
    })),
  });

/** Every way the dice can land, one total each, all equally likely: the brute force the engine must agree with. */
function allTotals(entries: Entries): number[] {
  let totals = [0];
  for (const { faces, count } of entries)
    for (let i = 0; i < count; i++)
      totals = totals.flatMap((total) =>
        faces.map((face) => total + (face as number)),
      );
  return totals;
}

/** The figures straight from the list of totals, with counts in place of chances wherever they can be exact. */
function bruteForce(totals: readonly number[]) {
  const n = totals.length;
  const counts = new Map<number, number>();
  for (const total of totals) counts.set(total, (counts.get(total) ?? 0) + 1);
  const mean = totals.reduce((a, b) => a + b, 0) / n;
  const central = (k: number) =>
    totals.reduce((a, total) => a + (total - mean) ** k, 0) / n;
  const variance = central(2);
  const most = Math.max(...counts.values());
  const sorted = [...totals].sort((a, b) => a - b);
  // The smallest x with #(X ≤ x) / n ≥ k / 20: the (⌈k·n/20⌉)-th smallest total, in whole numbers.
  const quantile = (k: number) => sorted[Math.ceil((k * n) / 20) - 1];
  return {
    mean,
    variance,
    skewness: variance > 0 ? central(3) / variance ** 1.5 : undefined,
    excessKurtosis: variance > 0 ? central(4) / variance ** 2 - 3 : undefined,
    entropy: -[...counts.values()].reduce(
      (a, count) => a + (count / n) * Math.log2(count / n),
      0,
    ),
    modes: [...counts.entries()]
      .filter(([, count]) => count === most)
      .map(([value]) => value)
      .sort((a, b) => a - b),
    median: quantile(10),
    percentiles: PERCENTILES.map((_, index) => quantile(index + 1)),
  };
}

describe('percentiles', () => {
  it('lists 5 % to 95 % in steps of 5', () => {
    expect(PERCENTILES).toHaveLength(19);
    expect(PERCENTILES[0]).toBe(0.05);
    expect(PERCENTILES[9]).toBe(0.5);
    expect(PERCENTILES[18]).toBe(0.95);
  });

  it('takes the smallest total that reaches the chance', () => {
    const d20 = sum([20, 1]);
    expect(PERCENTILES.map((p) => percentile(d20, p))).toEqual(
      Array.from({ length: 19 }, (_, i) => i + 1),
    );
    expect(percentile(sum([6, 1]), 1)).toBe(6);
    expect(percentile(sum([6, 1]), 0.01)).toBe(1);
    // ½ exactly: 1d2's first face reaches it, it does not need the second.
    expect(percentile(sum([2, 1]), 0.5)).toBe(1);
    expect(percentile(sum([6, 2]), 0.5)).toBe(7);
  });

  it('forgives a sum of chances a rounding error short, and no more', () => {
    const justShort = { min: 0, probabilities: [0.5 - 1e-12, 0.5 + 1e-12] };
    expect(percentile(justShort, 0.5)).toBe(0);
    const short = { min: 0, probabilities: [0.5 - 1e-9, 0.5 + 1e-9] };
    expect(percentile(short, 0.5)).toBe(1);
  });

  it('agrees with the median of summarize', () => {
    fc.assert(
      fc.property(smallPool, (entries) => {
        const distribution = distributionOf(entries);
        expect(fingerprint(distribution).median).toBe(
          summarize(distribution).median,
        );
      }),
    );
  });
});

describe('modes', () => {
  it('finds the single peak, a tie and a flat die', () => {
    expect(modes(sum([6, 2]))).toEqual([7]);
    expect(modes(sum([6, 3]))).toEqual([10, 11]);
    expect(modes(sum([6, 1]))).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('counts chances within the tolerance as tied, and none further off', () => {
    const top = 0.5;
    expect(
      modes({ min: 0, probabilities: [top, top * (1 - MODE_TOLERANCE)] }),
    ).toEqual([0, 1]);
    expect(
      modes({ min: 0, probabilities: [top, top * (1 - 2 * MODE_TOLERANCE)] }),
    ).toEqual([0]);
  });

  it('skips totals that cannot come up', () => {
    // 2d[0,2]: 0, 2 or 4, never an odd total.
    const evens = numericSumDistribution({
      entries: [{ die: customDie([0, 2]), count: 2 }],
    });
    expect(modes(evens)).toEqual([2]);
    expect(modes({ min: 5, probabilities: [0.5, 0, 0.5] })).toEqual([5, 7]);
  });

  it('gathers consecutive values into runs', () => {
    expect(runs([])).toEqual([]);
    expect(runs([7])).toEqual([{ from: 7, to: 7 }]);
    expect(runs([1, 2, 3, 4, 5, 6])).toEqual([{ from: 1, to: 6 }]);
    expect(runs([-1, 0, 2, 4, 5])).toEqual([
      { from: -1, to: 0 },
      { from: 2, to: 2 },
      { from: 4, to: 5 },
    ]);
  });
});

describe('fingerprint', () => {
  it('matches the closed forms for n dN', () => {
    for (const [sides, count] of [
      [6, 1],
      [6, 2],
      [6, 3],
      [8, 4],
      [20, 2],
      [10, 7],
      [100, 22],
    ]) {
      const figures = fingerprint(sum([sides, count]));
      const square = sides ** 2;
      expect(figures.mean).toBeCloseTo((count * (sides + 1)) / 2, 9);
      expect(figures.variance).toBeCloseTo((count * (square - 1)) / 12, 6);
      expect(figures.standardDeviation).toBeCloseTo(
        Math.sqrt((count * (square - 1)) / 12),
        9,
      );
      expect(figures.skewness).toBeCloseTo(0, 9);
      expect(figures.excessKurtosis).toBeCloseTo(
        (-6 * (square + 1)) / (5 * count * (square - 1)),
        9,
      );
    }
    expect(fingerprint(sum([20, 1])).entropy).toBeCloseTo(Math.log2(20), 12);
    expect(fingerprint(sum([2, 2])).entropy).toBeCloseTo(1.5, 12);
  });

  it('matches the closed forms of a lopsided die', () => {
    // d[1,1,2] is 1 + a coin that lands heads one time in three.
    const p = 1 / 3;
    const figures = fingerprint(
      numericSumDistribution({
        entries: [{ die: customDie([1, 1, 2]), count: 1 }],
      }),
    );
    expect(figures.mean).toBeCloseTo(1 + p, 12);
    expect(figures.variance).toBeCloseTo(p * (1 - p), 12);
    expect(figures.skewness).toBeCloseTo((1 - 2 * p) / Math.sqrt(p * (1 - p)));
    expect(figures.excessKurtosis).toBeCloseTo(
      (1 - 6 * p * (1 - p)) / (p * (1 - p)),
    );
    expect(figures.entropy).toBeCloseTo(
      -(p * Math.log2(p) + (1 - p) * Math.log2(1 - p)),
      12,
    );
    expect(figures.modes).toEqual([1]);
    expect(figures.median).toBe(1);
  });

  it('gives a sure total no spread, no shape and no surprise', () => {
    const figures = fingerprint(
      numericSumDistribution({
        entries: [{ die: customDie([3, 3]), count: 2 }],
      }),
    );
    expect(figures.mean).toBe(6);
    expect(figures.variance).toBe(0);
    expect(figures.standardDeviation).toBe(0);
    expect(figures.skewness).toBeUndefined();
    expect(figures.excessKurtosis).toBeUndefined();
    expect(Object.is(figures.entropy, 0)).toBe(true);
    expect(figures.modes).toEqual([6]);
    expect(figures.median).toBe(6);
    expect(figures.percentiles.every((value) => value === 6)).toBe(true);
  });

  it('gives a two-valued die its shape, however rare the second value', () => {
    const figures = fingerprint({ min: 0, probabilities: [0.999, 0.001] });
    expect(figures.skewness).toBeGreaterThan(30);
    expect(figures.excessKurtosis).toBeGreaterThan(900);
  });

  it('agrees with brute force over every way small pools can land', () => {
    fc.assert(
      fc.property(smallPool, (entries) => {
        const figures = fingerprint(distributionOf(entries));
        const expected = bruteForce(allTotals(entries));
        expect(figures.mean).toBeCloseTo(expected.mean, 9);
        expect(figures.variance).toBeCloseTo(expected.variance, 9);
        expect(figures.standardDeviation).toBeCloseTo(
          Math.sqrt(expected.variance),
          9,
        );
        if (expected.skewness === undefined) {
          expect(figures.skewness).toBeUndefined();
          expect(figures.excessKurtosis).toBeUndefined();
        } else {
          expect(figures.skewness).toBeCloseTo(expected.skewness, 6);
          expect(figures.excessKurtosis).toBeCloseTo(
            expected.excessKurtosis ?? NaN,
            6,
          );
        }
        expect(figures.entropy).toBeCloseTo(expected.entropy, 9);
        expect(figures.modes).toEqual(expected.modes);
        expect(figures.median).toBe(expected.median);
        expect(figures.percentiles).toEqual(expected.percentiles);
      }),
      { numRuns: 200 },
    );
  });

  it('is exact for a big mixed set: 5d6 + 22d100 + 20d20', () => {
    const figures = fingerprint(sum([6, 5], [100, 22], [20, 20]));
    // Independent dice: means and variances add, third central moments add (each 0 here).
    expect(figures.mean).toBeCloseTo(5 * 3.5 + 22 * 50.5 + 20 * 10.5, 6);
    expect(figures.variance).toBeCloseTo(
      (5 * 35) / 12 + (22 * 9999) / 12 + (20 * 399) / 12,
      4,
    );
    expect(figures.skewness).toBeCloseTo(0, 6);
    // Fourth cumulants add: κ₄ of 1dN is −(N² − 1)(N² + 1)/120.
    const k4 =
      (-5 * 35 * 37) / 120 - (22 * 9999 * 10001) / 120 - (20 * 399 * 401) / 120;
    expect(figures.excessKurtosis).toBeCloseTo(k4 / figures.variance ** 2, 6);
    // Symmetric around its mean, 1,338.5: the two totals either side tie, and the percentiles mirror each other.
    expect(figures.modes).toEqual([1338, 1339]);
    expect(figures.median).toBe(1338);
    figures.percentiles.forEach((value, index) => {
      const mirrored = value + figures.percentiles[18 - index];
      expect(mirrored).toBeGreaterThanOrEqual(2676);
      expect(mirrored).toBeLessThanOrEqual(2678);
    });
  });
});

describe('overlay', () => {
  it('gives each total its own point when the range is small', () => {
    const { bins, curves } = overlay([sum([6, 2])]);
    expect(bins.map((bin) => bin.from)).toEqual([
      2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);
    expect(bins.every((bin) => bin.from === bin.to)).toBe(true);
    curves[0].forEach((p, i) =>
      expect(p).toBeCloseTo(sum([6, 2]).probabilities[i], 12),
    );
  });

  it('joins the ranges and leaves a pool out where it cannot land', () => {
    const { bins, curves } = overlay([sum([6, 3]), sum([10, 2])]);
    expect(bins[0]).toEqual({ from: 2, to: 2 });
    expect(bins.at(-1)).toEqual({ from: 20, to: 20 });
    // 3d6 runs from 3 to 18: its ends are in, the totals past them are not.
    expect(curves[0][0]).toBeUndefined();
    expect(curves[0][1]).toBeCloseTo(1 / 216, 12);
    expect(curves[0][16]).toBeCloseTo(1 / 216, 12);
    expect(curves[0][17]).toBeUndefined();
    expect(curves[1][0]).toBeCloseTo(1 / 100, 12);
    expect(curves[1][18]).toBeCloseTo(1 / 100, 12);
  });

  it('keeps a point per total up to the limit', () => {
    const { bins } = overlay([uniform(1, OVERLAY_PER_VALUE_MAX)]);
    expect(bins).toHaveLength(OVERLAY_PER_VALUE_MAX);
    expect(bins[0]).toEqual({ from: 1, to: 1 });
  });

  it('past the limit, takes the narrowest round width that fits the points', () => {
    // 0 to 599 fits sixty ranges of ten exactly.
    const exact = overlay([uniform(0, OVERLAY_MAX_POINTS * 10)]);
    expect(exact.bins).toHaveLength(OVERLAY_MAX_POINTS);
    expect(exact.bins[0]).toEqual({ from: 0, to: 9 });
    expect(exact.curves[0][0]).toBeCloseTo(1 / 600, 12);
    // 1 to 121 starts its ranges at a round 0.
    const wide = overlay([uniform(1, OVERLAY_PER_VALUE_MAX + 1)]);
    expect(wide.bins[0]).toEqual({ from: 0, to: 4 });
    expect(wide.bins.at(-1)).toEqual({ from: 120, to: 124 });
    // A range half outside the pool averages over all its totals: here 4 of 5 and 2 of 5 possible.
    expect(wide.curves[0][0]).toBeCloseTo(((4 / 121) * 1) / 5, 12);
    expect(wide.curves[0].at(-1)).toBeCloseTo(2 / 121 / 5, 12);
    // Far from 0, the ranges start at the round number below the range: 1,003 to 1,602 in twentieths from 1,000.
    const far = overlay([uniform(1003, 600)]);
    expect(far.bins[0]).toEqual({ from: 1000, to: 1019 });
    expect(far.bins.at(-1)).toEqual({ from: 1600, to: 1619 });
  });

  it('lays 3d6 and a big mixed set on one axis, with no spike', () => {
    const big = sum([6, 5], [100, 22], [20, 20]);
    const { bins, curves } = overlay([sum([6, 3]), big]);
    expect(bins.length).toBeLessThanOrEqual(OVERLAY_MAX_POINTS);
    const width = bins[0].to - bins[0].from + 1;
    expect(width).toBe(50);
    expect(bins[0].from).toBe(0);
    // All of 3d6 falls into the first range, averaged over its fifty totals.
    expect(curves[0][0]).toBeCloseTo(1 / 50, 12);
    expect(curves[0].slice(1).every((p) => p === undefined)).toBe(true);
    const covered = curves[1].reduce((a: number, p) => a + (p ?? 0), 0);
    expect(covered * width).toBeGreaterThan(1 - 2 * TAIL_PROBABILITY);
  });

  it('holds all but the tails of every pool, each point a fair average', () => {
    fc.assert(
      fc.property(smallPool, smallPool, (a, b) => {
        const distributions = [distributionOf(a), distributionOf(b)];
        const { bins, curves } = overlay(distributions);
        const width = bins[0].to - bins[0].from + 1;
        expect(bins.length).toBeLessThanOrEqual(OVERLAY_PER_VALUE_MAX);
        bins.forEach((bin, i) => {
          if (i > 0) expect(bin.from).toBe(bins[i - 1].to + 1);
          expect(bin.to - bin.from + 1).toBe(width);
        });
        curves.forEach((curve) => {
          expect(curve).toHaveLength(bins.length);
          const covered = curve.reduce((x: number, p) => x + (p ?? 0), 0);
          expect(covered * width).toBeGreaterThan(1 - 2 * TAIL_PROBABILITY);
          expect(covered * width).toBeLessThan(1 + 1e-9);
          curve.forEach((p) => expect(Number.isFinite(p ?? 0)).toBe(true));
        });
      }),
    );
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  binIndex,
  binnedFrequencies,
  binProbability,
  binsFor,
  likelyRange,
  MAX_BINS,
  niceWidths,
  PER_VALUE_MAX,
} from './bins';
import { customDie, standardDie } from './dice';
import {
  countDistribution,
  maxValue,
  numericSumDistribution,
} from './distribution';

const sum = (...entries: [sides: number, count: number][]) =>
  numericSumDistribution({
    entries: entries.map(([sides, count]) => ({
      die: standardDie(sides),
      count,
    })),
  });
const bigSet = sum([6, 5], [100, 22], [20, 20]);
const text = (bins: ReturnType<typeof binsFor>) =>
  bins.map((bin) => `${bin.tail ?? ''}${bin.from}-${bin.to}`);

describe('bins', () => {
  it('offers round widths up to the first one that is wide enough', () => {
    expect(niceWidths(1)).toEqual([1]);
    expect(niceWidths(30)).toEqual([1, 2, 5, 10, 20, 25, 50]);
    expect(niceWidths(250)).toEqual([1, 2, 5, 10, 20, 25, 50, 100, 200, 250]);
  });

  it('finds the likely range, cutting off at most 1 in 10,000 at each end', () => {
    expect(likelyRange(sum([6, 2]))).toEqual([2, 12]);
    // 6d6: a 6 (1 in 46,656) and a 36 are cut off; 7 and 35 (7 in 46,656 or less, together 1.5 in 10,000) stay.
    expect(likelyRange(sum([6, 6]))).toEqual([7, 35]);
  });

  it('keeps one bar per total for small ranges', () => {
    expect(text(binsFor(sum([6, 2])))).toEqual(
      Array.from({ length: 11 }, (_, i) => `${i + 2}-${i + 2}`),
    );
    const six = binsFor(sum([6, 6]));
    expect(six[0]).toEqual({ from: 6, to: 6, tail: 'low' });
    expect(six.at(-1)).toEqual({ from: 36, to: 36, tail: 'high' });
    expect(six).toHaveLength(31);
  });

  it('leaves out totals that cannot come up', () => {
    const gaps = numericSumDistribution({
      entries: [{ die: customDie([1, 10]), count: 2 }],
    });
    expect(text(binsFor(gaps))).toEqual(['2-2', '11-11', '20-20']);
    // Every die surely meets the condition: 3 successes, nothing below, no empty tail.
    const certain = countDistribution(
      { entries: [{ die: standardDie(6), count: 3 }] },
      { kind: 'atLeast', value: 1 },
    );
    expect(text(binsFor(certain))).toEqual(['3-3']);
  });

  it('starts at the smallest total when nothing is cut off below', () => {
    const d100 = text(binsFor(sum([100, 1])));
    expect(d100).toHaveLength(20);
    expect(d100.slice(0, 2)).toEqual(['1-5', '6-10']);
    expect(d100.at(-1)).toBe('96-100');
  });

  it('cuts a wide pool into round ranges with a tail at each end', () => {
    const bins = binsFor(bigSet);
    expect(bins[0]).toEqual({ from: 47, to: 799, tail: 'low' });
    expect(bins[1]).toEqual({ from: 800, to: 849 });
    expect(bins.at(-2)).toEqual({ from: 1800, to: 1849 });
    expect(bins.at(-1)).toEqual({ from: 1850, to: 2630, tail: 'high' });
    expect(bins).toHaveLength(23);
  });

  it('clamps a round start below the smallest total', () => {
    // The smallest total (47) is cut off as too rare, the round start (45) lies below it: the first range is 47–49.
    const distribution = {
      min: 47,
      probabilities: [5e-5, ...Array<number>(99).fill((1 - 5e-5) / 99)],
    };
    expect(likelyRange(distribution)).toEqual([48, 146]);
    const bins = binsFor(distribution);
    expect(bins[0]).toEqual({ from: 47, to: 49 });
    expect(bins[1]).toEqual({ from: 50, to: 54 });
    expect(bins.at(-1)).toEqual({ from: 145, to: 146 });
    expect(binProbability(distribution, { from: 0, to: 46 })).toBe(0);
    expect(binProbability(distribution, { from: 140, to: 999 })).toBeCloseTo(
      (7 * (1 - 5e-5)) / 99,
      12,
    );
  });

  it('partitions every possible total into at most MAX_BINS ranges plus two tails', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.tuple(
            fc.constantFrom(2, 4, 6, 8, 10, 12, 20, 100),
            fc.integer({ min: 1, max: 12 }),
          ),
          { minLength: 1, maxLength: 3 },
        ),
        (entries) => {
          const distribution = sum(...entries);
          const bins = binsFor(distribution);
          const total = bins.reduce(
            (acc, bin) => acc + binProbability(distribution, bin),
            0,
          );
          expect(total).toBeCloseTo(1, 9);
          expect(bins[0].from).toBe(distribution.min);
          expect(bins.at(-1)?.to).toBe(maxValue(distribution));
          bins.slice(1).forEach((bin, index) => {
            expect(bin.from).toBe(bins[index].to + 1);
          });
          const inner = bins.filter((bin) => !bin.tail);
          const widths = new Set(
            inner.slice(1, -1).map((bin) => bin.to - bin.from + 1),
          );
          expect(widths.size).toBeLessThanOrEqual(1);
          if (inner.some((bin) => bin.to > bin.from))
            expect(inner.length).toBeLessThanOrEqual(MAX_BINS);
          else expect(inner.length).toBeLessThanOrEqual(PER_VALUE_MAX);
        },
      ),
    );
  });

  it('counts rolled totals per bin next to the expected count', () => {
    const bins = binsFor(bigSet);
    expect(binIndex(bins, 1320)).toBe(11);
    expect(binIndex(bins, 10)).toBe(-1);
    const list = binnedFrequencies([1320, 1349, 2000, 10], bigSet, bins);
    expect(list[11].count).toBe(2);
    expect(list.at(-1)?.count).toBe(1);
    expect(list.reduce((acc, f) => acc + f.count, 0)).toBe(3);
    expect(list.reduce((acc, f) => acc + f.expected, 0)).toBeCloseTo(4, 9);
    expect(list[11].expected).toBeCloseTo(
      4 * binProbability(bigSet, bins[11]),
      12,
    );
  });
});

describe('bins at their boundaries', () => {
  const die = (sides: number) => sum([sides, 1]);

  it('keeps a total whose own chance is exactly the tail probability', () => {
    expect(
      likelyRange({ min: 0, probabilities: [1e-4, 1 - 2e-4, 1e-4] }),
    ).toEqual([0, 2]);
  });

  it('gives up to 40 totals a bar each and cuts 41 into ranges', () => {
    expect(PER_VALUE_MAX).toBe(40);
    expect(binsFor(die(40))).toHaveLength(40);
    const d41 = binsFor(die(41));
    expect(d41).toHaveLength(21);
    expect(d41[0]).toEqual({ from: 1, to: 2 });
    expect(d41.at(-1)).toEqual({ from: 41, to: 41 });
  });

  it('takes a width that fills exactly MAX_BINS ranges', () => {
    expect(MAX_BINS).toBe(24);
    const d120 = binsFor(die(120));
    expect(d120).toHaveLength(24);
    expect(d120.every((bin) => bin.to - bin.from === 4)).toBe(true);
  });

  it('keeps empty ranges between the totals that can come up', () => {
    const gaps = numericSumDistribution({
      entries: [{ die: customDie([1, 100]), count: 1 }],
    });
    const bins = binsFor(gaps);
    expect(bins).toHaveLength(20);
    expect(binProbability(gaps, bins[1])).toBe(0);
  });

  it('counts a total at the start of a range and in the low tail', () => {
    const bins = binsFor(bigSet);
    expect(binIndex(bins, 1300)).toBe(11);
    expect(binIndex(bins, 47)).toBe(0);
    expect(binnedFrequencies([100], bigSet, bins)[0].count).toBe(1);
  });
});

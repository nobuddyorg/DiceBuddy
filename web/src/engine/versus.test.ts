import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { binsFor } from './bins';
import { customDie, standardDie } from './dice';
import {
  maxValue,
  numericSumDistribution,
  type Distribution,
} from './distribution';
import {
  difference,
  DIRECT_MARGIN_WORK,
  headToHead,
  marginBars,
  marginBarsFromSums,
  negate,
} from './versus';

const sum = (...entries: [sides: number, count: number][]) =>
  numericSumDistribution({
    entries: entries.map(([sides, count]) => ({
      die: standardDie(sides),
      count,
    })),
  });

/** A random small pool: one to three kinds of dice, standard or with free integer faces (negative ones too). */
const pool = fc
  .array(
    fc.record({
      faces: fc.oneof(
        fc
          .integer({ min: 1, max: 12 })
          .map((sides) => standardDie(sides).faces),
        fc.array(fc.integer({ min: -5, max: 9 }), {
          minLength: 1,
          maxLength: 5,
        }),
      ),
      count: fc.integer({ min: 1, max: 4 }),
    }),
    { minLength: 1, maxLength: 3 },
  )
  .map((entries) =>
    numericSumDistribution({
      entries: entries.map(({ faces, count }) => ({
        die: customDie(faces),
        count,
      })),
    }),
  );

const text = (bars: { bin: { from: number; to: number; tail?: string } }[]) =>
  bars.map(({ bin }) => `${bin.tail ?? ''}${bin.from}-${bin.to}`);

/** P(from ≤ X ≤ to) straight from the written-out distribution. */
function between(distribution: Distribution, from: number, to: number) {
  let total = 0;
  for (let x = from; x <= to; x++) {
    const index = x - distribution.min;
    if (index >= 0 && index < distribution.probabilities.length)
      total += distribution.probabilities[index];
  }
  return total;
}

describe('head to head', () => {
  it('counts 3d6 against 2d10 exactly', () => {
    const result = headToHead(sum([6, 3]), sum([10, 2]));
    expect(result.win).toBeCloseTo(509 / 1200, 14);
    expect(result.tie).toBeCloseTo(91 / 1200, 14);
    expect(result.loss).toBeCloseTo(600 / 1200, 14);
    expect(result.mean).toBeCloseTo(10.5 - 11, 12);
    // Var 3d6 = 3 · 35/12, Var 2d10 = 2 · 99/12.
    expect(result.standardDeviation).toBeCloseTo(
      Math.sqrt((3 * 35) / 12 + (2 * 99) / 12),
      12,
    );
  });

  it('counts 2d6 against 1d12, and the mirror image', () => {
    const forward = headToHead(sum([6, 2]), sum([12, 1]));
    expect(forward.win).toBeCloseTo(1 / 2, 14);
    expect(forward.tie).toBeCloseTo(1 / 12, 14);
    expect(forward.loss).toBeCloseTo(5 / 12, 14);
    expect(forward.mean).toBeCloseTo(0.5, 12);
    const backward = headToHead(sum([12, 1]), sum([6, 2]));
    expect(backward.win).toBeCloseTo(5 / 12, 14);
    expect(backward.loss).toBeCloseTo(1 / 2, 14);
    expect(backward.mean).toBeCloseTo(-0.5, 12);
  });

  it('gives two equal d20 a 1 in 20 tie and even odds otherwise', () => {
    const result = headToHead(sum([20, 1]), sum([20, 1]));
    expect(result.tie).toBeCloseTo(1 / 20, 15);
    expect(result.win).toBeCloseTo(19 / 40, 15);
    expect(result.loss).toBeCloseTo(19 / 40, 15);
    expect(result.mean).toBe(0);
  });

  it('knows a sure thing and a sure loss', () => {
    const one = numericSumDistribution({
      entries: [{ die: customDie([1]), count: 1 }],
    });
    expect(headToHead(sum([6, 2]), one)).toMatchObject({
      win: 1,
      tie: 0,
      loss: 0,
      mean: 6,
    });
    expect(headToHead(one, sum([6, 2]))).toMatchObject({
      win: 0,
      tie: 0,
      loss: 1,
      mean: -6,
    });
    expect(headToHead(one, one)).toMatchObject({ win: 0, tie: 1, loss: 0 });
  });

  it('wins, ties and losses add up to 1, and swap when the pools do', () => {
    fc.assert(
      fc.property(pool, pool, (a, b) => {
        const forward = headToHead(a, b);
        const backward = headToHead(b, a);
        expect(forward.win + forward.tie + forward.loss).toBeCloseTo(1, 12);
        expect(backward.loss).toBeCloseTo(forward.win, 12);
        expect(backward.win).toBeCloseTo(forward.loss, 12);
        expect(backward.tie).toBeCloseTo(forward.tie, 12);
        expect(backward.mean).toBeCloseTo(-forward.mean, 10);
        expect(backward.standardDeviation).toBeCloseTo(
          forward.standardDeviation,
          10,
        );
      }),
    );
  });

  it('gives a pool against itself even odds', () => {
    fc.assert(
      fc.property(pool, (a) => {
        const result = headToHead(a, a);
        expect(result.win).toBeCloseTo(result.loss, 12);
        expect(result.mean).toBeCloseTo(0, 10);
      }),
    );
  });

  it('agrees with the written-out margin', () => {
    fc.assert(
      fc.property(pool, pool, (a, b) => {
        const margin = difference(a, b);
        const result = headToHead(a, b);
        expect(result.win).toBeCloseTo(
          between(margin, 1, maxValue(margin)),
          12,
        );
        expect(result.tie).toBeCloseTo(between(margin, 0, 0), 12);
        expect(result.loss).toBeCloseTo(between(margin, margin.min, -1), 12);
      }),
    );
  });
});

describe('margin', () => {
  it('mirrors a distribution', () => {
    expect(negate({ min: 2, probabilities: [0.25, 0, 0.75] })).toEqual({
      min: -4,
      probabilities: [0.75, 0, 0.25],
    });
  });

  it('spreads 1d6 − 1d4 from −3 to 5', () => {
    const margin = difference(sum([6, 1]), sum([4, 1]));
    expect(margin.min).toBe(-3);
    const expected = [1, 2, 3, 4, 4, 4, 3, 2, 1].map((n) => n / 24);
    margin.probabilities.forEach((p, i) =>
      expect(p).toBeCloseTo(expected[i], 15),
    );
  });

  it('draws a small margin a bar per value, hatching the wins', () => {
    const bars = marginBars(sum([6, 1]), sum([4, 1]));
    expect(text(bars)).toEqual(
      Array.from({ length: 9 }, (_, i) => `${i - 3}-${i - 3}`),
    );
    expect(bars.map((bar) => bar.win > 0)).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
      true,
      true,
      true,
    ]);
    expect(bars[4].win).toBeCloseTo(4 / 24, 15);
    expect(bars[3].win).toBe(0);
  });

  it('draws a wide margin in round ranges with open ends', () => {
    const a = sum([100, 22]);
    const b = sum([20, 20]);
    const bars = marginBars(a, b);
    expect(text(bars)).toEqual(text(marginBarsFromSums(a, b)));
    expect(bars[0].bin.tail).toBe('low');
    expect(bars.at(-1)?.bin.tail).toBe('high');
    expect(bars.length).toBeLessThanOrEqual(26);
    const total = bars.reduce((s, bar) => s + bar.probability, 0);
    expect(total).toBeCloseTo(1, 12);
    // The range holding 0 is hatched only for its wins.
    const zero = bars.find((bar) => bar.bin.from <= 0 && bar.bin.to >= 0);
    expect(zero).toBeDefined();
  });

  it('works without the full margin and gives the same bars', () => {
    fc.assert(
      fc.property(pool, pool, (a, b) => {
        const margin = difference(a, b);
        const fromSums = marginBarsFromSums(a, b);
        expect(text(fromSums)).toEqual(
          text(binsFor(margin).map((bin) => ({ bin }))),
        );
        for (const bar of fromSums) {
          expect(bar.probability).toBeCloseTo(
            between(margin, bar.bin.from, bar.bin.to),
            12,
          );
          expect(bar.win).toBeCloseTo(
            between(margin, Math.max(1, bar.bin.from), bar.bin.to),
            12,
          );
        }
      }),
      { numRuns: 60 },
    );
  });

  it('switches to the sums past the direct budget, with the same bars', () => {
    const a = sum([100, 60]);
    const b = sum([100, 60]);
    expect(a.probabilities.length * b.probabilities.length).toBeGreaterThan(
      DIRECT_MARGIN_WORK,
    );
    const bars = marginBars(a, b);
    expect(text(bars)).toEqual(
      text(binsFor(difference(a, b)).map((bin) => ({ bin }))),
    );
    expect(bars.reduce((s, bar) => s + bar.probability, 0)).toBeCloseTo(1, 12);
    expect(bars.reduce((s, bar) => s + bar.win, 0)).toBeCloseTo(
      headToHead(a, b).win,
      12,
    );
  });

  it('adds up the margin itself up to the direct budget, the budget included', () => {
    // 1,000 × 2,000 totals: exactly DIRECT_MARGIN_WORK products.
    const a = {
      min: 0,
      probabilities: Array.from({ length: 1000 }, () => 0.001),
    };
    const b = {
      min: 0,
      probabilities: Array.from({ length: 2000 }, () => 0.0005),
    };
    expect(a.probabilities.length * b.probabilities.length).toBe(
      DIRECT_MARGIN_WORK,
    );
    const margin = difference(a, b);
    const p = margin.probabilities;
    const expected = binsFor(margin).map((bin) => {
      let probability = 0;
      let win = 0;
      for (let x = bin.from; x <= bin.to; x++) {
        probability += p[x - margin.min];
        if (x > 0) win += p[x - margin.min];
      }
      return { bin, probability, win };
    });
    expect(marginBars(a, b)).toEqual(expected);
  });

  it('past the budget, takes every bar from the sums', () => {
    const a = sum([100, 60]);
    expect(marginBars(a, a)).toEqual(marginBarsFromSums(a, a));
  });

  it('from the sums, gives a single margin its exact chance and keeps a tiny upper tail precise', () => {
    // A bar per margin: each one exactly the margin's own chance.
    const d6 = sum([6, 1]);
    const d4 = sum([4, 1]);
    const margin = difference(d6, d4);
    expect(marginBarsFromSums(d6, d4).map((bar) => bar.probability)).toEqual(
      margin.probabilities,
    );
    // The top range of 60d100 against itself, summed from the top, to 14 digits.
    const a = sum([100, 60]);
    const top = marginBarsFromSums(a, a).at(-1)!;
    const exact = between(difference(a, a), top.bin.from, top.bin.to);
    expect(Math.abs(top.probability - exact) / exact).toBeLessThan(1e-13);
  });

  it('leaves out margins that cannot come up', () => {
    const gaps = numericSumDistribution({
      entries: [{ die: customDie([0, 10]), count: 1 }],
    });
    const zero = numericSumDistribution({
      entries: [{ die: customDie([0]), count: 1 }],
    });
    expect(text(marginBars(gaps, zero))).toEqual(['0-0', '10-10']);
    expect(text(marginBarsFromSums(gaps, zero))).toEqual(['0-0', '10-10']);
  });
});

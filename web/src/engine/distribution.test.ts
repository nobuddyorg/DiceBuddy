import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { customDie, standardDie, type Die, type Pool } from './dice';
import {
  convolve,
  countDistribution,
  dieDistribution,
  faceMeets,
  maxValue,
  negate,
  numericSumDistribution,
  outcomes,
  probabilityAtLeast,
  probabilityAtMost,
  probabilityEqual,
  successProbability,
  sumDistribution,
  summarize,
} from './distribution';

const pool = (...entries: [Die, number][]): Pool => ({
  entries: entries.map(([die, count]) => ({ die, count })),
});
const d = standardDie;

describe('sum distribution', () => {
  it('gives 2d6 the triangle of 1..6..1 over 36', () => {
    const distribution = numericSumDistribution(pool([d(6), 2]));
    expect(distribution.min).toBe(2);
    expect(maxValue(distribution)).toBe(12);
    const expected = [1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1].map((n) => n / 36);
    distribution.probabilities.forEach((p, i) =>
      expect(p).toBeCloseTo(expected[i], 12),
    );
  });

  it('matches hand-counted 3d6 values', () => {
    const distribution = numericSumDistribution(pool([d(6), 3]));
    expect(probabilityEqual(distribution, 3)).toBeCloseTo(1 / 216, 12);
    expect(probabilityEqual(distribution, 10)).toBeCloseTo(27 / 216, 12);
    expect(probabilityEqual(distribution, 11)).toBeCloseTo(27 / 216, 12);
    expect(probabilityAtLeast(distribution, 17)).toBeCloseTo(4 / 216, 12);
    expect(probabilityAtMost(distribution, 4)).toBeCloseTo(4 / 216, 12);
  });

  it('gives a d20 1/20 per face', () => {
    const distribution = numericSumDistribution(pool([d(20), 1]));
    expect(probabilityEqual(distribution, 1)).toBeCloseTo(0.05);
    expect(probabilityEqual(distribution, 20)).toBeCloseTo(0.05);
    expect(probabilityEqual(distribution, 21)).toBe(0);
    expect(probabilityEqual(distribution, 0)).toBe(0);
    expect(probabilityAtLeast(distribution, 15)).toBeCloseTo(0.3);
    expect(probabilityAtLeast(distribution, -5)).toBe(1);
    expect(probabilityAtMost(distribution, 100)).toBe(1);
    expect(probabilityAtMost(distribution, 0)).toBe(0);
  });

  it('handles a mixed pool 1d6 + 1d8', () => {
    const distribution = numericSumDistribution(pool([d(6), 1], [d(8), 1]));
    expect(distribution.min).toBe(2);
    expect(maxValue(distribution)).toBe(14);
    expect(probabilityEqual(distribution, 7)).toBeCloseTo(6 / 48);
    expect(probabilityEqual(distribution, 9)).toBeCloseTo(6 / 48);
    expect(probabilityEqual(distribution, 2)).toBeCloseTo(1 / 48);
  });

  it('handles custom numeric faces, negatives included', () => {
    const fudge = customDie([-1, -1, 0, 0, 1, 1]);
    const distribution = numericSumDistribution(pool([fudge, 2]));
    expect(distribution.min).toBe(-2);
    expect(probabilityEqual(distribution, 0)).toBeCloseTo(3 / 9);
    expect(probabilityEqual(distribution, -2)).toBeCloseTo(1 / 9);
    const lumpy = dieDistribution(customDie([1, 1, 2, 2, 3, 4]));
    expect(lumpy.probabilities).toEqual([2 / 6, 2 / 6, 1 / 6, 1 / 6]);
  });

  it('moves every total by the modifier, with the same chances', () => {
    const plain = numericSumDistribution(pool([d(10), 2]));
    const plusOne = numericSumDistribution({
      ...pool([d(10), 2]),
      modifier: 1,
    });
    expect(plusOne).toEqual({ min: 3, probabilities: plain.probabilities });
    expect(maxValue(plusOne)).toBe(21);
    expect(probabilityEqual(plusOne, 12)).toBeCloseTo(10 / 100);
    const minusTwo = numericSumDistribution({
      ...pool([d(20), 1]),
      modifier: -2,
    });
    expect(minusTwo.min).toBe(-1);
    expect(maxValue(minusTwo)).toBe(18);
    expect(summarize(minusTwo).mean).toBeCloseTo(8.5);
  });

  it('takes dice away: 1d20-1d4 runs from -3 to 19', () => {
    const distribution = numericSumDistribution({
      entries: [
        { die: d(20), count: 1 },
        { die: d(4), count: 1, negative: true },
      ],
    });
    expect(distribution.min).toBe(-3);
    expect(maxValue(distribution)).toBe(19);
    // Each of the 80 pairs once: -3 only as 1 - 4, 12 as 13 - 1 to 16 - 4.
    expect(probabilityEqual(distribution, -3)).toBeCloseTo(1 / 80, 12);
    expect(probabilityEqual(distribution, 0)).toBeCloseTo(4 / 80, 12);
    expect(probabilityEqual(distribution, 12)).toBeCloseTo(4 / 80, 12);
    expect(probabilityEqual(distribution, 19)).toBeCloseTo(1 / 80, 12);
    // Below 0 only when the d4 beats the d20: (0 + 1 + 2 + 3) of 80.
    expect(probabilityAtMost(distribution, -1)).toBeCloseTo(6 / 80, 12);
    expect(probabilityAtLeast(distribution, 0)).toBeCloseTo(74 / 80, 12);
    const summary = summarize(distribution);
    expect(summary.mean).toBeCloseTo(10.5 - 2.5, 12);
    expect(summary.variance).toBeCloseTo((400 - 1) / 12 + (16 - 1) / 12, 12);
    expect(summary.min).toBe(-3);
    expect(summary.max).toBe(19);
  });

  it('takes dice away with a modifier: 2d6-1d6+3', () => {
    const distribution = numericSumDistribution({
      entries: [
        { die: d(6), count: 2 },
        { die: d(6), count: 1, negative: true },
      ],
      modifier: 3,
    });
    expect(distribution.min).toBe(2 - 6 + 3);
    expect(maxValue(distribution)).toBe(12 - 1 + 3);
    // 2d6 equal to the d6: (0 + 1 + 2 + 3 + 4 + 5) of 216, then 3 more.
    expect(probabilityEqual(distribution, 3)).toBeCloseTo(15 / 216, 12);
    expect(probabilityEqual(distribution, -1)).toBeCloseTo(1 / 216, 12);
    expect(probabilityEqual(distribution, 14)).toBeCloseTo(1 / 216, 12);
    expect(summarize(distribution).mean).toBeCloseTo(7 - 3.5 + 3, 12);
  });

  it('gives a die less the same die a symmetric spread around 0', () => {
    const distribution = numericSumDistribution({
      entries: [
        { die: d(6), count: 1 },
        { die: d(6), count: 1, negative: true },
      ],
    });
    expect(distribution.min).toBe(-5);
    const expected = [1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1].map((n) => n / 36);
    distribution.probabilities.forEach((p, i) =>
      expect(p).toBeCloseTo(expected[i], 12),
    );
    // Only dice taken away: every total below 0.
    const minus = numericSumDistribution({
      entries: [{ die: d(4), count: 2, negative: true }],
    });
    expect(minus.min).toBe(-8);
    expect(maxValue(minus)).toBe(-2);
    expect(probabilityEqual(minus, -5)).toBeCloseTo(4 / 16, 12);
  });

  it('mirrors a distribution around 0', () => {
    expect(negate({ min: 2, probabilities: [0.5, 0.25, 0.25] })).toEqual({
      min: -4,
      probabilities: [0.25, 0.25, 0.5],
    });
    expect(negate(dieDistribution(customDie([-1, 0, 0, 3])))).toEqual({
      min: -3,
      probabilities: [0.25, 0, 0, 0.5, 0.25],
    });
    // A die whose highest face is 0 starts at 0, not at -0.
    expect(
      Object.is(negate({ min: -2, probabilities: [0.5, 0, 0.5] }).min, 0),
    ).toBe(true);
    // The input is left as it was.
    const input = { min: 1, probabilities: [0.75, 0.25] };
    negate(input);
    expect(input.probabilities).toEqual([0.75, 0.25]);
  });

  it('refuses to sum symbol dice', () => {
    const symbols = customDie(['★', '★', '☐']);
    expect(sumDistribution(pool([symbols, 1]))).toEqual({ kind: 'symbols' });
    expect(() => numericSumDistribution(pool([symbols, 1]))).toThrow(TypeError);
    expect(() => dieDistribution(symbols)).toThrow(TypeError);
  });

  it('gives an empty pool a certain zero', () => {
    expect(numericSumDistribution({ entries: [] })).toEqual({
      min: 0,
      probabilities: [1],
    });
  });

  it('computes 100d20 without blowing up', () => {
    const distribution = numericSumDistribution(pool([d(20), 100]));
    expect(distribution.min).toBe(100);
    expect(maxValue(distribution)).toBe(2000);
    expect(summarize(distribution).mean).toBeCloseTo(1050, 6);
  });

  it('skips zero-probability entries when convolving', () => {
    const gappy = { min: 0, probabilities: [0.5, 0, 0.5] };
    expect(convolve(gappy, gappy).probabilities).toEqual([
      0.25, 0, 0.5, 0, 0.25,
    ]);
    expect(outcomes(gappy)).toEqual([
      { value: 0, probability: 0.5 },
      { value: 2, probability: 0.5 },
    ]);
  });
});

describe('summary', () => {
  it('gives 2d6 mean 7, variance 35/6, median 7', () => {
    const summary = summarize(numericSumDistribution(pool([d(6), 2])));
    expect(summary.mean).toBeCloseTo(7);
    expect(summary.variance).toBeCloseTo(35 / 6);
    expect(summary.standardDeviation).toBeCloseTo(Math.sqrt(35 / 6));
    expect(summary.median).toBe(7);
    expect(summary.min).toBe(2);
    expect(summary.max).toBe(12);
  });

  it('takes the lower middle as the median of an even die', () => {
    expect(summarize(numericSumDistribution(pool([d(2), 1]))).median).toBe(1);
    expect(summarize(numericSumDistribution(pool([d(20), 1]))).median).toBe(10);
  });

  it('falls back to the largest value when rounding keeps the cumulative sum below one half', () => {
    expect(summarize({ min: 5, probabilities: [0.1, 0.1] }).median).toBe(6);
  });
});

describe('count distribution', () => {
  it('counts sixes in 2d6 as a binomial', () => {
    const distribution = countDistribution(pool([d(6), 2]), {
      kind: 'equals',
      value: 6,
    });
    expect(distribution.probabilities[0]).toBeCloseTo(25 / 36);
    expect(distribution.probabilities[1]).toBeCloseTo(10 / 36);
    expect(distribution.probabilities[2]).toBeCloseTo(1 / 36);
  });

  it('counts mixed dice with a Poisson binomial', () => {
    const distribution = countDistribution(pool([d(6), 1], [d(4), 1]), {
      kind: 'atLeast',
      value: 4,
    });
    // d6: 1/2, d4: 1/4.
    expect(distribution.probabilities).toEqual([0.375, 0.5, 0.125]);
  });

  it('counts symbols and at-most conditions', () => {
    const die = customDie(['★', '★', '☐', '☐', '☐', '☐']);
    expect(successProbability(die, { kind: 'symbol', label: '★' })).toBeCloseTo(
      1 / 3,
    );
    expect(successProbability(die, { kind: 'atLeast', value: 1 })).toBe(0);
    expect(successProbability(d(6), { kind: 'atMost', value: 2 })).toBeCloseTo(
      1 / 3,
    );
    expect(faceMeets(3, { kind: 'symbol', label: '3' })).toBe(false);
    const distribution = countDistribution(pool([die, 3]), {
      kind: 'symbol',
      label: '★',
    });
    expect(probabilityAtLeast(distribution, 2)).toBeCloseTo(7 / 27);
  });
});

const dieArbitrary = fc.oneof(
  fc.integer({ min: 1, max: 12 }).map((sides) => standardDie(sides)),
  fc
    .array(fc.integer({ min: -3, max: 9 }), { minLength: 1, maxLength: 7 })
    .map((faces) => customDie(faces)),
);
// Some dice taken away (1d20-1d4), some added.
const poolArbitrary = fc
  .array(fc.tuple(dieArbitrary, fc.integer({ min: 1, max: 3 }), fc.boolean()), {
    minLength: 1,
    maxLength: 4,
  })
  .map((entries): Pool => ({
    entries: entries.map(([die, count, negative]) =>
      negative ? { die, count, negative: true } : { die, count },
    ),
  }));

describe('properties', () => {
  it('sums every distribution to 1', () => {
    fc.assert(
      fc.property(poolArbitrary, (generated) => {
        const total = numericSumDistribution(generated).probabilities.reduce(
          (a, b) => a + b,
          0,
        );
        expect(total).toBeCloseTo(1, 9);
      }),
    );
  });

  it('has a mean equal to the sum of the dice means', () => {
    fc.assert(
      fc.property(poolArbitrary, (generated) => {
        // A die taken away takes its mean away.
        const expected = generated.entries.reduce(
          (sum, entry) =>
            sum +
            ((entry.negative ? -1 : 1) *
              entry.count *
              entry.die.faces.reduce<number>((a, f) => a + (f as number), 0)) /
              entry.die.faces.length,
          0,
        );
        expect(summarize(numericSumDistribution(generated)).mean).toBeCloseTo(
          expected,
          8,
        );
      }),
    );
  });

  it('does not depend on dice order', () => {
    fc.assert(
      fc.property(poolArbitrary, (generated) => {
        const reversed = { entries: [...generated.entries].reverse() };
        const a = numericSumDistribution(generated);
        const b = numericSumDistribution(reversed);
        expect(b.min).toBe(a.min);
        a.probabilities.forEach((p, i) =>
          expect(b.probabilities[i]).toBeCloseTo(p, 12),
        );
      }),
    );
  });

  it('mirrors the totals when every die is taken away instead of added', () => {
    fc.assert(
      fc.property(poolArbitrary, (generated) => {
        const flipped: Pool = {
          entries: generated.entries.map(({ die, count, negative }) =>
            negative ? { die, count } : { die, count, negative: true },
          ),
        };
        const a = numericSumDistribution(generated);
        const b = numericSumDistribution(flipped);
        expect(b.min).toBe(0 - maxValue(a));
        expect(maxValue(b)).toBe(0 - a.min);
        b.probabilities.forEach((p, i) =>
          expect(p).toBeCloseTo(
            a.probabilities[a.probabilities.length - 1 - i],
            12,
          ),
        );
      }),
    );
  });

  it('keeps P(≤ x) + P(≥ x + 1) = 1', () => {
    fc.assert(
      fc.property(
        poolArbitrary,
        fc.integer({ min: -40, max: 60 }),
        (generated, x) => {
          const distribution = numericSumDistribution(generated);
          expect(
            probabilityAtMost(distribution, x) +
              probabilityAtLeast(distribution, x + 1),
          ).toBeCloseTo(1, 9);
        },
      ),
    );
  });

  it('sums every count distribution to 1', () => {
    fc.assert(
      fc.property(
        poolArbitrary,
        fc.integer({ min: 0, max: 8 }),
        (generated, value) => {
          const distribution = countDistribution(generated, {
            kind: 'atLeast',
            value,
          });
          expect(
            distribution.probabilities.reduce((a, b) => a + b, 0),
          ).toBeCloseTo(1, 9);
        },
      ),
    );
  });
});

describe('distribution edge cases', () => {
  it('says why a sum is refused', () => {
    expect(() => dieDistribution(customDie(['★', 1]))).toThrow(
      'a die with symbol faces has no sum',
    );
    expect(() =>
      numericSumDistribution({
        entries: [{ die: customDie(['★']), count: 1 }],
      }),
    ).toThrow('the pool has symbol dice');
  });

  it('never compares a symbol with a number, even one that reads like a number', () => {
    // parseFace keeps these as labels; JavaScript would compare them as 1000, Infinity and 16.
    const labels = customDie(['1e3', 'Infinity', '0x10']);
    for (const condition of [
      { kind: 'atLeast', value: 1 },
      { kind: 'atMost', value: 2000 },
      { kind: 'equals', value: 16 },
    ] as const) {
      expect(successProbability(labels, condition)).toBe(0);
    }
  });
});

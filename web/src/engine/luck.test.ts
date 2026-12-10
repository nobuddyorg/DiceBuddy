import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { standardDie } from './dice';
import { numericSumDistribution, outcomes } from './distribution';
import { luckCurve, midPercentile, rollLuck, sessionLuck } from './luck';

const twoD6 = numericSumDistribution({
  entries: [{ die: standardDie(6), count: 2 }],
});
const d20 = numericSumDistribution({
  entries: [{ die: standardDie(20), count: 1 }],
});

describe('luck', () => {
  it('scores a roll by its mid-percentile', () => {
    expect(midPercentile(twoD6, 7)).toBeCloseTo(0.5);
    expect(midPercentile(twoD6, 12)).toBeCloseTo(1 - 1 / 72);
    expect(midPercentile(twoD6, 2)).toBeCloseTo(1 / 72);
    const luck = rollLuck({ total: 9, distribution: twoD6 });
    expect(luck.expected).toBeCloseTo(7);
    expect(luck.deviation).toBeCloseTo(2);
    expect(luck.variance).toBeCloseTo(35 / 6);
    expect(luck.z).toBeGreaterThan(0);
  });

  it('averages the mid-percentile to exactly ½ over all outcomes', () => {
    for (const distribution of [twoD6, d20]) {
      const mean = outcomes(distribution).reduce(
        (sum, { value, probability }) =>
          sum + probability * midPercentile(distribution, value),
        0,
      );
      expect(mean).toBeCloseTo(0.5, 12);
    }
  });

  it('combines rolls of different pools', () => {
    expect(sessionLuck([])).toEqual({
      rolls: 0,
      averageDeviation: 0,
      z: 0,
      percentile: 0.5,
    });
    const average = sessionLuck([
      { total: 7, distribution: twoD6 },
      { total: 10, distribution: d20 },
      { total: 11, distribution: d20 },
    ]);
    expect(average.percentile).toBeCloseTo(0.5, 6);
    const lucky = sessionLuck([
      { total: 12, distribution: twoD6 },
      { total: 20, distribution: d20 },
    ]);
    expect(lucky.rolls).toBe(2);
    expect(lucky.averageDeviation).toBeCloseTo((5 + 9.5) / 2);
    expect(lucky.percentile).toBeGreaterThan(0.99);
  });

  it('is symmetric: mirrored rolls mirror the percentile', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 2, max: 12 }), {
          minLength: 1,
          maxLength: 20,
        }),
        (totals) => {
          const luck = sessionLuck(
            totals.map((total) => ({ total, distribution: twoD6 })),
          );
          const mirrored = sessionLuck(
            totals.map((total) => ({ total: 14 - total, distribution: twoD6 })),
          );
          expect(luck.percentile + mirrored.percentile).toBeCloseTo(1, 6);
        },
      ),
    );
  });

  it('draws the curve with its chance band', () => {
    const curve = luckCurve([
      { total: 9, distribution: twoD6 },
      { total: 5, distribution: twoD6 },
      { total: 20, distribution: d20 },
    ]);
    expect(curve.map((point) => point.index)).toEqual([1, 2, 3]);
    expect(curve.map((point) => point.cumulativeDeviation)).toEqual(
      [2, 0, 9.5].map((v) => expect.closeTo(v, 9) as number),
    );
    expect(curve[2].standardDeviation).toBeCloseTo(
      Math.sqrt(35 / 6 + 35 / 6 + 399 / 12),
      9,
    );
  });
});

describe('session luck', () => {
  it("combines the rolls' z-scores by Stouffer's method, Σz / √n", () => {
    const roll = { total: 9, distribution: twoD6 };
    const single = rollLuck(roll).z;
    const four = sessionLuck([roll, roll, roll, roll]);
    expect(four.z).toBeCloseTo((4 * single) / 2, 12);
    expect(four.averageDeviation).toBeCloseTo(2, 12);
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { customDie, standardDie } from './dice';
import { numericSumDistribution, outcomes, summarize } from './distribution';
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
    expect(luck.standardised).toBeCloseTo(2 / Math.sqrt(35 / 6));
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
      averageStandardised: 0,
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
    expect(lucky.averageStandardised).toBeCloseTo(
      (5 / Math.sqrt(35 / 6) + 9.5 / Math.sqrt(399 / 12)) / 2,
    );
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

  describe('units', () => {
    const bigSet = numericSumDistribution({
      entries: [
        { die: standardDie(6), count: 5 },
        { die: standardDie(100), count: 22 },
        { die: standardDie(20), count: 20 },
      ],
    });

    it('keeps the deviation in points and the standardised one in standard deviations', () => {
      // Five rolls of 5d6+22d100+20d20 averaging 1347.4 against an expected 1338.5: 8.9 points, ≈ 0.06 σ (σ ≈ 137.9).
      const summary = summarize(bigSet);
      expect(summary.mean).toBeCloseTo(1338.5, 9);
      expect(summary.standardDeviation).toBeCloseTo(137.88, 2);
      const luck = sessionLuck(
        [1300, 1350, 1400, 1347, 1340].map((total) => ({
          total,
          distribution: bigSet,
        })),
      );
      expect(luck.averageDeviation).toBeCloseTo(8.9, 9);
      expect(luck.averageStandardised).toBeCloseTo(
        8.9 / summary.standardDeviation,
        9,
      );
      expect(luck.averageStandardised).toBeCloseTo(0.0645, 3);
    });

    it('divides each roll by its own pool before averaging', () => {
      const luck = sessionLuck([
        { total: 1438.5, distribution: bigSet },
        { total: 9, distribution: twoD6 },
      ]);
      expect(luck.averageDeviation).toBeCloseTo((100 + 2) / 2, 9);
      expect(luck.averageStandardised).toBeCloseTo(
        (100 / summarize(bigSet).standardDeviation + 2 / Math.sqrt(35 / 6)) / 2,
        9,
      );
    });

    it('scores a pool that cannot vary as 0 standard deviations', () => {
      const fixed = numericSumDistribution({
        entries: [{ die: customDie([3, 3]), count: 2 }],
      });
      expect(rollLuck({ total: 6, distribution: fixed }).standardised).toBe(0);
    });

    it('scales points with the faces but not standard deviations', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 2, max: 12 }),
          fc.integer({ min: 1, max: 4 }),
          fc.integer({ min: 2, max: 50 }),
          fc.integer({ min: -20, max: 20 }),
          fc.array(fc.nat(), { minLength: 1, maxLength: 8 }),
          (sides, count, factor, shift, picks) => {
            const faces = Array.from({ length: sides }, (_, i) => i + 1);
            const plain = numericSumDistribution({
              entries: [{ die: customDie(faces), count }],
            });
            const scaled = numericSumDistribution({
              entries: [
                {
                  die: customDie(faces.map((face) => face * factor + shift)),
                  count,
                },
              ],
            });
            const totals = picks.map(
              (pick) => count + (pick % plain.probabilities.length),
            );
            const a = sessionLuck(
              totals.map((total) => ({ total, distribution: plain })),
            );
            const b = sessionLuck(
              totals.map((total) => ({
                total: total * factor + count * shift,
                distribution: scaled,
              })),
            );
            expect(b.averageDeviation).toBeCloseTo(
              a.averageDeviation * factor,
              6,
            );
            expect(b.averageStandardised).toBeCloseTo(a.averageStandardised, 9);
            expect(a.averageStandardised).toBeCloseTo(
              a.averageDeviation / summarize(plain).standardDeviation,
              9,
            );
          },
        ),
      );
    });

    it('keeps the curve in points: the cumulative deviation and its band', () => {
      const curve = luckCurve([
        { total: 1438.5, distribution: bigSet },
        { total: 9, distribution: twoD6 },
      ]);
      expect(curve[1].cumulativeDeviation).toBeCloseTo(102, 9);
      expect(curve[1].standardDeviation).toBeCloseTo(
        Math.sqrt(summarize(bigSet).variance + 35 / 6),
        9,
      );
    });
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

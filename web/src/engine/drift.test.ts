import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  driftSeries,
  driftWindow,
  earlyVersusLate,
  runningShares,
  wilsonInterval,
} from './drift';

describe('Wilson interval', () => {
  it('matches reference values', () => {
    // 10 of 60, worked by hand: centre 0.186724, half-width 0.093592.
    const { lower, upper } = wilsonInterval(10, 60);
    expect(lower).toBeCloseTo(0.093132, 5);
    expect(upper).toBeCloseTo(0.280316, 5);
  });

  it('covers everything before any roll and stays inside [0, 1]', () => {
    expect(wilsonInterval(0, 0)).toEqual({ lower: 0, upper: 1 });
    expect(wilsonInterval(0, 10).lower).toBe(0);
    expect(wilsonInterval(10, 10).upper).toBeCloseTo(1, 12);
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5000 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (rolls, fraction) => {
          const hits = Math.round(rolls * fraction);
          const { lower, upper } = wilsonInterval(hits, rolls);
          expect(lower).toBeGreaterThanOrEqual(0);
          expect(upper).toBeLessThanOrEqual(1);
          expect(lower).toBeLessThanOrEqual(hits / rolls + 1e-12);
          expect(upper).toBeGreaterThanOrEqual(hits / rolls - 1e-12);
        },
      ),
    );
  });
});

describe('drift', () => {
  it('slides a window of at least five rolls per face', () => {
    expect(driftWindow(6, 0)).toBe(30);
    expect(driftWindow(6, 800)).toBe(100);
  });

  it('is empty until the first window is full', () => {
    expect(driftSeries([0, 1, 2], 6)).toEqual([]);
  });

  it('scores a perfectly even window below zero and a one-face window high', () => {
    const even = Array.from({ length: 30 }, (_, i) => i % 6);
    const [point] = driftSeries(even, 6, 30);
    expect(point.end).toBe(30);
    expect(point.z).toBeCloseTo(-5 / Math.sqrt(10), 12);
    const stuck = new Array<number>(30).fill(2);
    expect(driftSeries(stuck, 6, 30)[0].z).toBeGreaterThan(30);
  });

  it('shows a die that wears: even at first, one face later', () => {
    const sequence = [
      ...Array.from({ length: 120 }, (_, i) => i % 6),
      ...new Array<number>(120).fill(0),
    ];
    const points = driftSeries(sequence, 6, 30, 10);
    expect(points[0].z).toBeLessThan(0);
    expect(points.at(-1)?.z).toBeGreaterThan(10);
    expect(points.map((p) => p.end)).toEqual(
      Array.from({ length: points.length }, (_, i) => 30 + i * 10),
    );
  });

  it('counts each window exactly, by its own rolls only', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 3 }), {
          minLength: 20,
          maxLength: 80,
        }),
        fc.integer({ min: 4, max: 20 }),
        (sequence, window) => {
          for (const point of driftSeries(sequence, 4, window, 1)) {
            const counts = [0, 0, 0, 0];
            for (const face of sequence.slice(point.end - window, point.end))
              counts[face]++;
            const expected = window / 4;
            const chi = counts.reduce(
              (sum, c) => sum + (c - expected) ** 2 / expected,
              0,
            );
            expect(point.z).toBeCloseTo((chi - 3) / Math.sqrt(6), 9);
          }
        },
      ),
    );
  });

  it('compares the early half with the late half', () => {
    expect(earlyVersusLate([], 6)).toBeUndefined();
    expect(earlyVersusLate([0], 6)).toBeUndefined();
    expect(earlyVersusLate([1, 1, 1, 1], 6)).toBeUndefined();
    const same = earlyVersusLate([0, 1, 0, 1], 6);
    expect(same?.statistic).toBe(0);
    expect(same?.pValue).toBeCloseTo(1, 12);
    expect(same?.degreesOfFreedom).toBe(1);
    const changed = earlyVersusLate(
      [...new Array<number>(50).fill(0), ...new Array<number>(50).fill(1)],
      2,
    );
    expect(changed?.early).toEqual([50, 0]);
    expect(changed?.late).toEqual([0, 50]);
    expect(changed?.statistic).toBeCloseTo(100, 9);
    expect(changed?.pValue).toBeLessThan(1e-10);
  });

  it('samples running shares, always with the last roll', () => {
    expect(runningShares([], 3)).toEqual({ rolls: [], shares: [[], [], []] });
    const { rolls, shares } = runningShares([0, 1, 2, 0, 0], 3, 2);
    expect(rolls).toEqual([3, 5]);
    expect(shares[0]).toEqual([1 / 3, 3 / 5]);
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 5 }), { maxLength: 500 }),
        (sequence) => {
          const result = runningShares(sequence, 6, 50);
          expect(result.rolls.length).toBeLessThanOrEqual(51);
          if (sequence.length > 0)
            expect(result.rolls.at(-1)).toBe(sequence.length);
          result.rolls.forEach((_, index) =>
            expect(
              result.shares.reduce((sum, s) => sum + s[index], 0),
            ).toBeCloseTo(1, 9),
          );
        },
      ),
    );
  });
});

describe('drift, in detail', () => {
  it('steps a quarter of the window by default', () => {
    const sequence = Array.from({ length: 60 }, (_, index) => index % 6);
    expect(driftWindow(6, 60)).toBe(30);
    expect(driftSeries(sequence, 6).map((point) => point.end)).toEqual([
      30, 37, 44, 51, 58,
    ]);
  });
});

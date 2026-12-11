import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { probabilityAtLeast, probabilityEqual } from './distribution';
import { binomial, expectedTries, MAX_TRIES, triesFor } from './tries';
import { attemptsFor, successWithin } from './until';

describe('binomial', () => {
  it('counts the hits of three coin flips', () => {
    expect(binomial(3, 0.5)).toEqual({
      min: 0,
      probabilities: [1 / 8, 3 / 8, 3 / 8, 1 / 8],
    });
  });

  it('gives the exact chances for a six in ten rolls', () => {
    const hits = binomial(10, 1 / 6);
    expect(hits.min).toBe(0);
    expect(hits.probabilities).toHaveLength(11);
    expect(probabilityEqual(hits, 0)).toBeCloseTo((5 / 6) ** 10, 15);
    expect(probabilityEqual(hits, 1)).toBeCloseTo(9765625 / 30233088, 15);
    expect(probabilityEqual(hits, 2)).toBeCloseTo(1953125 / 6718464, 15);
    expect(probabilityAtLeast(hits, 2)).toBeCloseTo(0.5154832513304628, 14);
    expect(probabilityEqual(hits, 10)).toBeCloseTo(6 ** -10, 20);
    expect(probabilityEqual(binomial(4, 1 / 6), 4)).toBeCloseTo(1 / 1296, 16);
  });

  it('handles certain and impossible hits and no tries', () => {
    expect(binomial(3, 0)).toEqual({ min: 0, probabilities: [1, 0, 0, 0] });
    expect(binomial(3, 1)).toEqual({ min: 0, probabilities: [0, 0, 0, 1] });
    expect(binomial(0, 0.3)).toEqual({ min: 0, probabilities: [1] });
    expect(binomial(2.7, 0.5).probabilities).toHaveLength(3);
  });

  it('copes with thousands of tries', () => {
    const hits = binomial(10_000, 0.5);
    expect(probabilityEqual(hits, 5000)).toBeCloseTo(0.007978646139382154, 12);
    expect(probabilityEqual(hits, 0)).toBe(0);
    expect(hits.probabilities.every(Number.isFinite)).toBe(true);
  });

  it('sums to 1, has mean n · p and matches 1 − (1 − p)ⁿ for at least one hit', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 400 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (n, p) => {
          const hits = binomial(n, p);
          const total = hits.probabilities.reduce((s, x) => s + x, 0);
          expect(total).toBeCloseTo(1, 12);
          const mean = hits.probabilities.reduce((s, x, k) => s + x * k, 0);
          expect(mean).toBeCloseTo(n * p, 8);
          expect(probabilityAtLeast(hits, 1)).toBeCloseTo(
            successWithin(p, n),
            10,
          );
          expect(hits.probabilities.every((x) => x >= 0)).toBe(true);
        },
      ),
    );
  });

  it('is symmetric: hits with p are misses with 1 − p', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 200 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (n, p) => {
          const hits = binomial(n, p).probabilities;
          const misses = binomial(n, 1 - p).probabilities;
          hits.forEach((x, k) => expect(x).toBeCloseTo(misses[n - k], 12));
        },
      ),
    );
  });
});

describe('tries for several hits', () => {
  it('finds the tries for two sixes', () => {
    expect(triesFor(1 / 6, 2, 0.5)).toBe(10);
    expect(triesFor(1 / 6, 2, 0.9)).toBe(22);
    expect(triesFor(1 / 6, 2, 0.99)).toBe(37);
    expect(triesFor(1 / 6, 3, 0.5)).toBe(16);
  });

  it('is the "until it works" answer for one hit', () => {
    expect(triesFor(1 / 6, 1, 0.5)).toBe(4);
    expect(triesFor(1 / 6, 1, 0.9)).toBe(13);
    expect(triesFor(1 / 6, 1, 0.99)).toBe(26);
  });

  it('handles the edges', () => {
    expect(triesFor(0.5, 0, 0.9)).toBe(0);
    expect(triesFor(0.5, 3, 0)).toBe(0);
    expect(triesFor(0, 2, 0.5)).toBe(Infinity);
    expect(triesFor(1, 4, 0.99)).toBe(4);
    expect(triesFor(0.5, 1, 0.5)).toBe(1);
    expect(triesFor(0.5, 2, 0.25)).toBe(2);
    expect(triesFor(1e-9, 1, 0.5)).toBe(Infinity);
    expect(triesFor(1e-6, 2, 0.99)).toBe(Infinity);
    expect(MAX_TRIES).toBe(1_000_000);
  });

  it('agrees with the binomial: n tries reach the target, n − 1 do not', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.02, max: 0.98, noNaN: true }),
        fc.integer({ min: 1, max: 6 }),
        fc.double({ min: 0.05, max: 0.99, noNaN: true }),
        (p, hits, target) => {
          const n = triesFor(p, hits, target);
          expect(n).toBeGreaterThanOrEqual(hits);
          expect(
            probabilityAtLeast(binomial(n, p), hits),
          ).toBeGreaterThanOrEqual(target - 1e-9);
          if (n > hits)
            expect(probabilityAtLeast(binomial(n - 1, p), hits)).toBeLessThan(
              target + 1e-9,
            );
          if (hits === 1) expect(n).toBe(attemptsFor(p, target));
          // More hits or a higher target never need fewer tries.
          expect(triesFor(p, hits + 1, target)).toBeGreaterThanOrEqual(n);
          expect(
            triesFor(p, hits, Math.min(0.999, target + 0.05)),
          ).toBeGreaterThanOrEqual(n);
        },
      ),
    );
  });

  it('expects hits / p tries', () => {
    expect(expectedTries(1 / 6, 2)).toBeCloseTo(12, 12);
    expect(expectedTries(0.25, 1)).toBe(4);
    expect(expectedTries(0, 3)).toBe(Infinity);
  });
});

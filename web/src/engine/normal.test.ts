import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { normalCdf, normalDensity, normalQuantile } from './normal';

describe('normal distribution', () => {
  it('matches reference values', () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 7);
    expect(normalCdf(1)).toBeCloseTo(0.8413447461, 6);
    expect(normalCdf(-1.959963985)).toBeCloseTo(0.025, 6);
    expect(normalQuantile(0.975)).toBeCloseTo(1.959963985, 6);
    expect(normalQuantile(0.001)).toBeCloseTo(-3.090232306, 6);
    expect(normalQuantile(0.999)).toBeCloseTo(3.090232306, 6);
    expect(normalQuantile(0)).toBe(-Infinity);
    expect(normalQuantile(1)).toBe(Infinity);
    expect(normalDensity(0)).toBeCloseTo(0.3989422804, 9);
    expect(normalDensity(7, 7, 2)).toBeCloseTo(0.3989422804 / 2, 9);
  });

  it('has the quantile invert the CDF', () => {
    fc.assert(
      fc.property(fc.double({ min: 1e-6, max: 1 - 1e-6, noNaN: true }), (p) => {
        expect(normalCdf(normalQuantile(p))).toBeCloseTo(p, 6);
      }),
    );
  });
});

describe('normal distribution details', () => {
  it('scales the density by the standard deviation', () => {
    expect(normalDensity(1)).toBeCloseTo(0.2419707245191434, 12);
    expect(normalDensity(12, 10, 2)).toBeCloseTo(0.2419707245191434 / 2, 12);
  });

  it('has the quantile invert the CDF to within 1e-11 of the tail, far into it', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -12, max: -0.3, noNaN: true }),
        fc.boolean(),
        (exponent, upper) => {
          const tail = 10 ** exponent;
          const p = upper ? 1 - tail : tail;
          const error = Math.abs(normalCdf(normalQuantile(p)) - p);
          // Near 1 a double cannot resolve finer than Number.EPSILON.
          expect(error).toBeLessThanOrEqual(
            Math.max(1e-11 * tail, upper ? Number.EPSILON : 0),
          );
        },
      ),
    );
  });
});

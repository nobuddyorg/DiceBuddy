import { describe, expect, it } from 'vitest';

import {
  chiSquareCdf,
  chiSquareQuantile,
  effectSize,
  goodnessOfFit,
  logGamma,
  minimumRolls,
  noncentralChiSquareSurvival,
  power,
  regularizedGammaP,
  requiredRolls,
  verdict,
} from './chiSquare';

// Reference values from SciPy 1.x (scipy.stats.chi2 / ncx2).
describe('chi-square distribution', () => {
  it('matches reference CDF values', () => {
    expect(1 - chiSquareCdf(11.0705, 5)).toBeCloseTo(0.0499999554, 7);
    expect(chiSquareCdf(3, 2)).toBeCloseTo(0.7768698399, 9);
    expect(chiSquareCdf(40, 30)).toBeCloseTo(0.8951357189, 9);
    expect(chiSquareCdf(0.5, 1)).toBeCloseTo(0.5204998778, 9);
    expect(chiSquareCdf(0, 3)).toBe(0);
  });

  it('inverts the CDF', () => {
    expect(chiSquareQuantile(0.95, 5)).toBeCloseTo(11.0704976935, 6);
    expect(chiSquareQuantile(0.95, 1)).toBeCloseTo(3.8414588207, 6);
  });

  it('computes ln Γ, small arguments included', () => {
    expect(logGamma(5)).toBeCloseTo(Math.log(24), 12);
    expect(logGamma(0.5)).toBeCloseTo(Math.log(Math.sqrt(Math.PI)), 12);
    expect(logGamma(0.25)).toBeCloseTo(1.2880225246980774, 12);
    expect(regularizedGammaP(2, 0)).toBe(0);
  });

  it('matches reference noncentral survival values', () => {
    expect(noncentralChiSquareSurvival(11.07, 5, 10)).toBeCloseTo(
      0.6774683691,
      6,
    );
    expect(noncentralChiSquareSurvival(30, 19, 200)).toBeCloseTo(1, 9);
    expect(noncentralChiSquareSurvival(11.0705, 5, 0)).toBeCloseTo(0.05, 6);
  });
});

describe('power', () => {
  it('plans 257 rolls for a d6 and 1563 for a d20 (one face 1.5× as often, α 5 %, power 80 %)', () => {
    expect(effectSize(6)).toBeCloseTo(0.05, 12);
    expect(requiredRolls(6)).toBe(257);
    expect(requiredRolls(20)).toBe(1563);
    expect(power(257, 6)).toBeGreaterThanOrEqual(0.8);
    expect(power(256, 6)).toBeLessThan(0.8);
  });

  it('handles a coin, where the loaded face takes all that is left', () => {
    expect(effectSize(2, 3)).toBeCloseTo(1, 12);
    expect(requiredRolls(2, 3)).toBeLessThan(20);
  });
});

describe('goodness of fit', () => {
  it('computes the statistic, p-value and residuals', () => {
    const fit = goodnessOfFit([10, 10, 10, 10, 10, 30]);
    expect(fit.rolls).toBe(80);
    expect(fit.statistic).toBeCloseTo(
      ((10 - 80 / 6) ** 2 * 5 + (30 - 80 / 6) ** 2) / (80 / 6),
      9,
    );
    expect(fit.degreesOfFreedom).toBe(5);
    expect(fit.mostDeviating).toBe(5);
    expect(fit.residuals[5]).toBeGreaterThan(4);
    expect(fit.pValue).toBeLessThan(0.001);
  });

  it('accepts given probabilities and reports nothing for no rolls', () => {
    const fit = goodnessOfFit([0, 0], [0.25, 0.75]);
    expect(fit.pValue).toBe(1);
    expect(fit.statistic).toBe(0);
    expect(fit.residuals).toEqual([0, 0]);
    expect(() => goodnessOfFit([5])).toThrow(RangeError);
  });

  it('says not enough, fair, or which face is off', () => {
    expect(minimumRolls(6)).toBe(30);
    expect(verdict(goodnessOfFit([1, 1, 1, 1, 1, 1]))).toEqual({
      kind: 'notEnough',
      needed: 24,
    });
    expect(verdict(goodnessOfFit([10, 11, 9, 10, 10, 10]))).toEqual({
      kind: 'fair',
    });
    expect(verdict(goodnessOfFit([10, 10, 10, 10, 10, 30]))).toEqual({
      kind: 'suspicious',
      face: 5,
      direction: 'often',
    });
    expect(verdict(goodnessOfFit([20, 20, 20, 20, 20, 0]))).toEqual({
      kind: 'suspicious',
      face: 5,
      direction: 'rarely',
    });
  });
});

describe('chi-square details', () => {
  it('reflects ln Γ below ½', () => {
    // Γ(¼) = 3.6256099082219083…
    expect(logGamma(0.25)).toBeCloseTo(Math.log(3.6256099082219083), 12);
    // Near 0, ln Γ(x) = −ln x − γx + π²x²/12 − …; the Lanczos sum alone is off by 5e-12 there.
    const x = 1e-5;
    const eulerGamma = 0.5772156649015329;
    expect(logGamma(x)).toBeCloseTo(
      -Math.log(x) - eulerGamma * x + (Math.PI ** 2 / 12) * x * x,
      13,
    );
  });

  it('switches from the series to the continued fraction at a + 1', () => {
    // P(2, 1) = 1 − 2/e; the continued fraction would divide by zero at x = a − 1.
    expect(regularizedGammaP(2, 1)).toBeCloseTo(1 - 2 / Math.E, 14);
    // Far above a + 1 the series would overflow.
    expect(regularizedGammaP(1, 2000)).toBe(1);
    expect(regularizedGammaP(1, -1)).toBe(0);
  });

  it('measures each face in standard deviations of its count', () => {
    const fit = goodnessOfFit([10, 30, 20]);
    // Expected 20 each, standard deviation √(20 · ⅔).
    const sd = Math.sqrt(20 * (2 / 3));
    expect(fit.residuals[0]).toBeCloseTo(-10 / sd, 12);
    expect(fit.residuals[1]).toBeCloseTo(10 / sd, 12);
    expect(fit.residuals[2]).toBe(0);
    // A tie in size goes to the first face.
    expect(fit.mostDeviating).toBe(0);
    expect(goodnessOfFit([5, 20, 20, 20, 20, 20]).mostDeviating).toBe(0);
    expect(() => goodnessOfFit([5])).toThrow('a test needs at least two faces');
  });

  it('judges from exactly the minimum rolls, at exactly the significance level', () => {
    const fit = goodnessOfFit([5, 5, 5, 5, 5, 5]);
    expect(fit.rolls).toBe(minimumRolls(6));
    expect(verdict(fit)).toEqual({ kind: 'fair' });
    // Significant means p below α.
    expect(verdict({ ...fit, pValue: 0.05 })).toEqual({ kind: 'fair' });
  });
});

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

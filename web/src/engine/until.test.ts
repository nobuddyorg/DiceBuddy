import { describe, expect, it } from 'vitest';

import { attemptsFor, expectedAttempts, successWithin } from './until';

describe('until it works', () => {
  it('waits 6 rolls on average for a six', () => {
    expect(expectedAttempts(1 / 6)).toBeCloseTo(6);
    expect(expectedAttempts(0)).toBe(Infinity);
    expect(expectedAttempts(-0.1)).toBe(Infinity);
  });

  it('gives the chance within n rolls', () => {
    expect(successWithin(1 / 6, 5)).toBeCloseTo(1 - (5 / 6) ** 5);
    expect(successWithin(1, 1)).toBe(1);
    expect(successWithin(1, 0)).toBe(0);
    // A certain event a rounding error above 1 stays a certainty.
    expect(successWithin(1 + 2 ** -52, 1)).toBe(1);
  });

  it('gives the rolls needed for a target chance', () => {
    expect(attemptsFor(1 / 6, 0.5)).toBe(4);
    expect(attemptsFor(1 / 6, 0.9)).toBe(13);
    expect(attemptsFor(0.5, 0.5)).toBe(1);
    expect(attemptsFor(0, 0.5)).toBe(Infinity);
    expect(attemptsFor(1, 0.9)).toBe(1);
    expect(attemptsFor(1, 1)).toBe(1);
    expect(attemptsFor(0.3, 0)).toBe(0);
  });
});

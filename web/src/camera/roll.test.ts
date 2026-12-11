import { describe, expect, it } from 'vitest';

import { customDie, standardDie } from '@/engine/dice';

import { cameraRoll, nextValue, readsAsD6 } from './roll';

describe('readsAsD6', () => {
  it('takes a die showing 1 to 6, in any order', () => {
    expect(readsAsD6(standardDie(6))).toBe(true);
    expect(readsAsD6(customDie([6, 5, 4, 3, 2, 1]))).toBe(true);
  });

  it('refuses other dice', () => {
    expect(readsAsD6(standardDie(8))).toBe(false);
    expect(readsAsD6(customDie([1, 1, 2, 3, 4, 5]))).toBe(false);
    expect(readsAsD6(customDie([1, 2, 3, 4, 5, 6, 7]))).toBe(false);
    expect(readsAsD6(customDie([0, 1, 2, 3, 4, 5]))).toBe(false);
  });
});

describe('cameraRoll', () => {
  it('is a roll of as many d6 as were read, with their faces', () => {
    const d6 = standardDie(6);
    expect(cameraRoll([3, 6])).toEqual({
      pool: { entries: [{ die: d6, count: 2 }] },
      results: [
        { die: d6, faceIndex: 2, face: 3 },
        { die: d6, faceIndex: 5, face: 6 },
      ],
    });
  });
});

describe('nextValue', () => {
  it('counts up and round again; an unread die starts at 1', () => {
    expect([1, 2, 3, 4, 5, 6].map(nextValue)).toEqual([2, 3, 4, 5, 6, 1]);
    expect(nextValue(undefined)).toBe(1);
  });
});

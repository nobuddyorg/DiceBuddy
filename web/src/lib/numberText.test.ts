import { describe, expect, it } from 'vitest';

import { readNumber } from './numberText';

describe('readNumber', () => {
  it('reads whole numbers by default, of either sign', () => {
    expect(readNumber('12')).toBe(12);
    expect(readNumber('-5')).toBe(-5);
    expect(readNumber(' 7 ')).toBe(7);
    expect(readNumber('2.6')).toBe(3);
    expect(readNumber('-2.6')).toBe(-3);
    expect(readNumber('1e3')).toBe(1000);
    expect(readNumber('0')).toBe(0);
  });

  it('reads nothing while the field holds no number yet', () => {
    for (const text of ['', ' ', '-', 'abc', 'Infinity', '1e999'])
      expect(readNumber(text), text).toBeUndefined();
  });

  it('keeps the number in its range, and its decimals when asked', () => {
    expect(readNumber('0', { min: 1 })).toBe(1);
    expect(readNumber('-3', { min: 1, max: 10 })).toBe(1);
    expect(readNumber('50', { min: 1, max: 10 })).toBe(10);
    expect(readNumber('10', { min: 1, max: 10 })).toBe(10);
    expect(readNumber('1', { min: 1, max: 10 })).toBe(1);
    expect(readNumber('12.5', { max: 100, whole: false })).toBe(12.5);
    expect(readNumber('150', { min: 0, max: 100, whole: false })).toBe(100);
    expect(readNumber('-0.5', { min: 0, whole: false })).toBe(0);
  });
});

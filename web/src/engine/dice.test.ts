import { describe, expect, it } from 'vitest';

import {
  customDie,
  diceCount,
  expandPool,
  faceList,
  isNumericDie,
  isNumericPool,
  isStandardDie,
  normalizePool,
  poolNumericFaces,
  poolSymbols,
  standardDie,
} from './dice';

describe('dice', () => {
  it('builds standard dice with stable ids', () => {
    expect(standardDie(6)).toEqual({ id: 'd6', faces: [1, 2, 3, 4, 5, 6] });
    expect(isStandardDie(standardDie(20))).toBe(true);
    expect(() => standardDie(0)).toThrow(RangeError);
    expect(() => standardDie(1.5)).toThrow(RangeError);
    expect(() => standardDie(1001)).toThrow(RangeError);
  });

  it('derives custom ids from the faces', () => {
    expect(customDie([1, 1, 2]).id).toBe('custom:[1,1,2]');
    expect(customDie(['★', '☐']).id).toBe(customDie(['★', '☐']).id);
    expect(isStandardDie(customDie([1, 2]))).toBe(false);
    expect(() => customDie([])).toThrow(RangeError);
    expect(faceList([1, '★'])).toBe('[1,★]');
  });

  it('describes pools', () => {
    const symbols = customDie(['★', 2, '☐', '★']);
    const pool = {
      entries: [
        { die: standardDie(4), count: 2 },
        { die: symbols, count: 1 },
      ],
    };
    expect(diceCount(pool)).toBe(3);
    expect(expandPool(pool).map((die) => die.id)).toEqual([
      'd4',
      'd4',
      symbols.id,
    ]);
    expect(isNumericDie(symbols)).toBe(false);
    expect(isNumericPool(pool)).toBe(false);
    expect(poolSymbols(pool)).toEqual(['★', '☐']);
    expect(poolNumericFaces(pool)).toEqual([1, 2, 3, 4]);
  });

  it('merges duplicate entries and drops empty ones', () => {
    const pool = normalizePool({
      entries: [
        { die: standardDie(6), count: 1 },
        { die: standardDie(8), count: 0 },
        { die: standardDie(6), count: 2 },
      ],
    });
    expect(pool.entries).toEqual([{ die: standardDie(6), count: 3 }]);
  });
});

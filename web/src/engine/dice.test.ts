import { describe, expect, it } from 'vitest';

import {
  customDie,
  diceCount,
  entrySign,
  expandPool,
  faceList,
  formatModifier,
  hasNegativeDice,
  isNumericDie,
  isNumericPool,
  isStandardDie,
  MAX_SPAN,
  normalizePool,
  poolModifier,
  poolNumericFaces,
  poolSigns,
  poolSpan,
  poolSymbols,
  standardDie,
  withModifier,
} from './dice';

describe('dice', () => {
  it('builds standard dice with stable ids', () => {
    expect(standardDie(6)).toEqual({ id: 'd6', faces: [1, 2, 3, 4, 5, 6] });
    expect(isStandardDie(standardDie(20))).toBe(true);
    expect(() => standardDie(0)).toThrow(RangeError);
    expect(() => standardDie(1.5)).toThrow(RangeError);
    expect(() => standardDie(1001)).toThrow(RangeError);
    expect(() => standardDie(0)).toThrow('a standard die has 1 to 1000 sides');
    expect(standardDie(1000).faces).toHaveLength(1000);
  });

  it('tells standard dice by their whole id', () => {
    // A named die's id is a uuid, which can end in "d" and digits.
    const named = { id: 'named:0f8e2c1a-77b4-4b1d42', faces: [1, 2] };
    expect(isStandardDie(named)).toBe(false);
    expect(isStandardDie({ id: 'd20x', faces: [1, 2] })).toBe(false);
  });

  it('derives custom ids from the faces', () => {
    expect(customDie([1, 1, 2]).id).toBe('custom:[1,1,2]');
    expect(customDie(['★', '☐']).id).toBe(customDie(['★', '☐']).id);
    expect(isStandardDie(customDie([1, 2]))).toBe(false);
    expect(() => customDie([])).toThrow(RangeError);
    expect(() => customDie([])).toThrow('a die needs at least one face');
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
    expect(
      poolNumericFaces({
        entries: [{ die: customDie([5, 1, 10, 2]), count: 1 }],
      }),
    ).toEqual([1, 2, 5, 10]);
  });

  it('measures how far apart the lowest and highest total of a pool lie', () => {
    expect(poolSpan({ entries: [] })).toBe(0);
    expect(poolSpan({ entries: [{ die: standardDie(6), count: 3 }] })).toBe(15);
    // Each kind adds its own; symbols have no numbers, a mixed die only its numeric faces' spread.
    expect(
      poolSpan({
        entries: [
          { die: customDie([-5, 3, 1]), count: 2 },
          { die: customDie(['★', '☐']), count: 4 },
          { die: customDie(['★', 2, 7]), count: 1 },
        ],
        modifier: 100,
      }),
    ).toBe(21);
    expect(
      poolSpan({ entries: [{ die: standardDie(1000), count: 100 }] }),
    ).toBe(MAX_SPAN);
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
    expect(pool).not.toHaveProperty('modifier');
    expect(
      normalizePool({
        entries: [
          { die: standardDie(6), count: 1 },
          { die: standardDie(6), count: 1 },
        ],
        modifier: -2,
      }),
    ).toEqual({ entries: [{ die: standardDie(6), count: 2 }], modifier: -2 });
  });

  it('keeps dice taken away apart from the same dice added', () => {
    const d6 = standardDie(6);
    const d4 = standardDie(4);
    const pool = normalizePool({
      entries: [
        { die: d6, count: 2 },
        { die: d4, count: 1, negative: true },
        { die: d6, count: 1, negative: true },
        { die: d4, count: 2, negative: true },
        { die: d6, count: 1 },
        { die: d4, count: 0, negative: true },
      ],
      modifier: 1,
    });
    expect(pool).toEqual({
      entries: [
        { die: d6, count: 3 },
        { die: d4, count: 3, negative: true },
        { die: d6, count: 1, negative: true },
      ],
      modifier: 1,
    });
    // Added dice carry no flag at all, so a pool reads the same however it was built.
    expect(pool.entries[0]).not.toHaveProperty('negative');
    expect(diceCount(pool)).toBe(7);
    expect(poolSpan(pool)).toBe(4 * 5 + 3 * 3);
    expect(hasNegativeDice(pool)).toBe(true);
    expect(hasNegativeDice({ entries: [{ die: d6, count: 2 }] })).toBe(false);
    expect(entrySign(pool.entries[0])).toBe(1);
    expect(entrySign(pool.entries[1])).toBe(-1);
    // One sign per physical die, alongside expandPool.
    expect(poolSigns(pool)).toEqual([1, 1, 1, -1, -1, -1, -1]);
    expect(expandPool(pool).map((die) => die.id)).toEqual([
      'd6',
      'd6',
      'd6',
      'd4',
      'd4',
      'd4',
      'd6',
    ]);
    expect(poolSigns({ entries: [] })).toEqual([]);
  });

  it('keeps a flat modifier with the pool, and none at all when it is 0', () => {
    const d10 = { entries: [{ die: standardDie(10), count: 2 }] };
    expect(poolModifier(d10)).toBe(0);
    expect(poolModifier({ ...d10, modifier: 3 })).toBe(3);
    expect(withModifier(d10, 1)).toEqual({ ...d10, modifier: 1 });
    expect(withModifier({ ...d10, modifier: 4 }, 0)).toEqual(d10);
    expect(withModifier({ ...d10, modifier: 4 }, 0)).not.toHaveProperty(
      'modifier',
    );
    expect(formatModifier(1)).toBe('+1');
    expect(formatModifier(-2)).toBe('-2');
    expect(formatModifier(0)).toBe('');
  });
});

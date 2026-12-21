import { describe, expect, it } from 'vitest';

import { customDie, standardDie } from './dice';
import { chiSquareCdf } from './chiSquare';
import {
  cryptoSource,
  diceTotal,
  rollDie,
  rollPool,
  seededSource,
  rollTotal,
  totalOf,
  uniformInt,
  type RandomSource,
} from './random';

function scripted(values: number[]): RandomSource {
  return { name: 'scripted', nextUint32: () => values.shift() as number };
}

function chiSquarePValue(counts: number[]): number {
  const total = counts.reduce((a, b) => a + b, 0);
  const expected = total / counts.length;
  const statistic = counts.reduce(
    (sum, count) => sum + (count - expected) ** 2 / expected,
    0,
  );
  return 1 - chiSquareCdf(statistic, counts.length - 1);
}

describe('uniformInt', () => {
  it('rejects draws in the incomplete last block instead of folding them back (no modulo bias)', () => {
    // 2³² mod 6 = 4: the four largest draws would make 0..3 a hair likelier, so they are thrown away.
    const source = scripted([2 ** 32 - 1, 2 ** 32 - 4, 2 ** 32 - 5]);
    expect(uniformInt(source, 6)).toBe((2 ** 32 - 5) % 6);
  });

  it('accepts any draw when n divides 2³²', () => {
    expect(uniformInt(scripted([2 ** 32 - 1]), 2)).toBe(1);
    expect(uniformInt(scripted([123]), 1)).toBe(0);
  });

  it('refuses ranges it cannot serve', () => {
    const source = seededSource(1);
    expect(() => uniformInt(source, 0)).toThrow(RangeError);
    expect(() => uniformInt(source, 2.5)).toThrow(RangeError);
    expect(() => uniformInt(source, 2 ** 33)).toThrow(RangeError);
  });

  it('is uniform for a d6 over 60 000 seeded draws (chi-square)', () => {
    const source = seededSource(42);
    const counts = new Array<number>(6).fill(0);
    for (let i = 0; i < 60_000; i++) counts[uniformInt(source, 6)]++;
    expect(chiSquarePValue(counts)).toBeGreaterThan(0.01);
  });

  it('is uniform for a d20 from the crypto source (chi-square, α = 10⁻⁶ so it never flakes)', () => {
    const source = cryptoSource();
    const counts = new Array<number>(20).fill(0);
    for (let i = 0; i < 100_000; i++) counts[uniformInt(source, 20)]++;
    expect(chiSquarePValue(counts)).toBeGreaterThan(1e-6);
  });
});

describe('sources', () => {
  it('replays a seed and differs between seeds', () => {
    const draw = (seed: number) => {
      const source = seededSource(seed);
      return Array.from({ length: 5 }, () => source.nextUint32());
    };
    expect(draw(7)).toEqual(draw(7));
    expect(draw(7)).not.toEqual(draw(8));
    expect(
      draw(7).every(
        (value) => Number.isInteger(value) && value >= 0 && value < 2 ** 32,
      ),
    ).toBe(true);
    expect(seededSource(7).name).toContain('seed 7');
  });

  it('draws from getRandomValues in batches', () => {
    let calls = 0;
    const source = cryptoSource({
      getRandomValues: <T extends ArrayBufferView>(array: T) => {
        calls++;
        (array as unknown as Uint32Array).fill(calls);
        return array;
      },
    });
    expect(source.name).toBe('crypto.getRandomValues');
    expect(Array.from({ length: 65 }, () => source.nextUint32()).at(-1)).toBe(
      2,
    );
    expect(calls).toBe(2);
  });
});

describe('rolling', () => {
  it('rolls each die of the pool with its face and the die it came from', () => {
    const pool = {
      entries: [
        { die: standardDie(6), count: 2 },
        { die: customDie(['★', 3]), count: 1 },
      ],
    };
    const results = rollPool(pool, scripted([0, 5, 1]));
    expect(results.map((result) => result.face)).toEqual([1, 6, 3]);
    expect(results.map((result) => result.die.id)).toEqual([
      'd6',
      'd6',
      'custom:[★,3]',
    ]);
    expect(totalOf(results)).toBe(10);
    expect(totalOf([{ face: '★' }, { face: 2 }])).toBe(2);
    const d6 = { entries: [{ die: standardDie(6), count: 2 }] };
    expect(rollTotal(d6, [{ face: 3 }, { face: 4 }])).toBe(7);
    expect(rollTotal({ ...d6, modifier: -2 }, [{ face: 3 }, { face: 4 }])).toBe(
      5,
    );
    expect(rollDie(standardDie(4), scripted([3])).faceIndex).toBe(3);
  });

  it('takes away the faces of dice taken away', () => {
    const pool = {
      entries: [
        { die: standardDie(20), count: 1 },
        { die: standardDie(4), count: 2, negative: true as const },
        { die: standardDie(6), count: 1 },
      ],
      modifier: 1,
    };
    // In pool order: the d20, the two d4 taken away, then the d6.
    const results = rollPool(pool, scripted([14, 2, 0, 5]));
    expect(results.map((result) => result.face)).toEqual([15, 3, 1, 6]);
    expect(diceTotal(pool, results)).toBe(15 - 3 - 1 + 6);
    expect(rollTotal(pool, results)).toBe(15 - 3 - 1 + 6 + 1);
    // Without dice taken away it is the faces' sum; a 0 taken away is 0, not -0.
    expect(
      diceTotal(
        { entries: [{ die: standardDie(6), count: 2 }] },
        results.slice(0, 2),
      ),
    ).toBe(18);
    const zero = {
      entries: [{ die: customDie([0, 1]), count: 1, negative: true as const }],
    };
    expect(Object.is(diceTotal(zero, [{ face: 0 }]), 0)).toBe(true);
    expect(rollTotal(zero, [{ face: 1 }])).toBe(-1);
    // Symbols count nothing, wherever they stand.
    expect(
      diceTotal({ entries: [{ die: customDie(['★', 2]), count: 2 }] }, [
        { face: '★' },
        { face: 2 },
      ]),
    ).toBe(2);
  });
});

describe('reproducible sources', () => {
  it('replays the reference xoshiro128** stream, seeded through splitmix32', () => {
    // Cross-checked against an independent implementation of both algorithms; a change here changes every seeded run.
    const first = (seed: number) => {
      const source = seededSource(seed);
      return Array.from({ length: 6 }, () => source.nextUint32());
    };
    expect(first(0)).toEqual([
      3809008728, 1133695204, 53579671, 2891528803, 139681546, 2203266335,
    ]);
    expect(first(1)).toEqual([
      2442144158, 3238099751, 3819917871, 2104621829, 2021136066, 4223536128,
    ]);
    expect(first(42)).toEqual([
      2837322924, 544945897, 479756282, 3500138142, 339756180, 113173290,
    ]);
  });

  it('draws from the full 32-bit range', () => {
    const source = { name: 'fixed', nextUint32: () => 2 ** 32 - 1 };
    expect(uniformInt(source, 2 ** 32)).toBe(2 ** 32 - 1);
    expect(() => uniformInt(source, 2 ** 32 + 1)).toThrow(
      'n must be an integer from 1 to 2^32',
    );
  });
});

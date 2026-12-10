import { beforeEach, describe, expect, it, vi } from 'vitest';

import { customDie, standardDie, type Pool } from '@/engine/dice';
import type { RollRecord } from '@/storage/schema';

// Counts how often a sum distribution is actually computed, to see the cache at work.
const computed = vi.hoisted(() => ({ count: 0 }));
vi.mock('@/engine/distribution', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('@/engine/distribution')>();
  return {
    ...original,
    sumDistribution: (pool: Pool) => {
      computed.count++;
      return original.sumDistribution(pool);
    },
  };
});

/** The module afresh, so every test starts with an empty cache. */
async function freshRolls() {
  vi.resetModules();
  computed.count = 0;
  return import('./rolls');
}

const pool = (sides: number, count = 1): Pool => ({
  entries: [{ die: standardDie(sides), count }],
});
const symbols: Pool = {
  entries: [{ die: customDie(['★', '☐']), count: 1 }],
};

describe('pool keys', () => {
  it('names every entry by count and die id', async () => {
    const { poolKey } = await freshRolls();
    expect(
      poolKey({
        entries: [
          { die: standardDie(6), count: 2 },
          { die: standardDie(8), count: 1 },
        ],
      }),
    ).toBe('2×d6+1×d8');
  });
});

describe('cached sum distributions', () => {
  let rolls: Awaited<ReturnType<typeof freshRolls>>;
  beforeEach(async () => {
    rolls = await freshRolls();
  });

  it('computes each distinct pool once', () => {
    const first = rolls.cachedSumDistribution(pool(6, 2));
    expect(rolls.cachedSumDistribution(pool(6, 2))).toBe(first);
    expect(first?.min).toBe(2);
    expect(computed.count).toBe(1);
  });

  it('remembers that a symbol pool has no sum', () => {
    expect(rolls.cachedSumDistribution(symbols)).toBeUndefined();
    expect(rolls.cachedSumDistribution(symbols)).toBeUndefined();
    expect(computed.count).toBe(1);
  });

  it('holds 201 pools and starts over with the 202nd', () => {
    for (let sides = 2; sides <= 202; sides++)
      rolls.cachedSumDistribution(pool(sides));
    expect(computed.count).toBe(201);
    rolls.cachedSumDistribution(pool(2));
    expect(computed.count).toBe(201);
    rolls.cachedSumDistribution(pool(203));
    rolls.cachedSumDistribution(pool(2));
    expect(computed.count).toBe(203);
  });
});

describe('roll records', () => {
  const base = {
    id: 'r',
    sessionId: 's',
    time: 1,
    source: 'digital',
    hidden: false,
  } as const;

  it('has a total only when every face is a number', async () => {
    const { rollRecord } = await freshRolls();
    const mixedDie = customDie([3, '★']);
    const record = rollRecord({
      ...base,
      pool: { entries: [{ die: mixedDie, count: 2 }] },
      results: [
        { die: mixedDie, faceIndex: 0, face: 3 },
        { die: mixedDie, faceIndex: 1, face: '★' },
      ],
    });
    expect('total' in record).toBe(false);
  });

  it('leaves out the player and roll number when there are none', async () => {
    const { rollRecord } = await freshRolls();
    const d6 = standardDie(6);
    const record = rollRecord({
      ...base,
      pool: pool(6),
      results: [{ die: d6, faceIndex: 2, face: 3 }],
    });
    expect(record).toStrictEqual({
      ...base,
      pool: pool(6),
      dice: [{ dieId: 'd6', faceIndex: 2, face: 3 }],
      total: 3,
    });
  });

  it('scores only numeric pools that carry a total', async () => {
    const { scoredRolls } = await freshRolls();
    const record = (changes: Partial<RollRecord>): RollRecord => ({
      ...base,
      pool: pool(6),
      dice: [{ dieId: 'd6', faceIndex: 2, face: 3 }],
      total: 3,
      ...changes,
    });
    expect(scoredRolls([record({})])).toHaveLength(1);
    expect(scoredRolls([record({ pool: symbols })])).toEqual([]);
    expect(scoredRolls([record({ total: undefined })])).toEqual([]);
  });

  it('groups by pool, the most used first', async () => {
    const { rollsByPool } = await freshRolls();
    const record = (id: string, sides: number): RollRecord => ({
      ...base,
      id,
      pool: pool(sides),
      dice: [{ dieId: `d${sides}`, faceIndex: 0, face: 1 }],
      total: 1,
    });
    const groups = rollsByPool([
      record('a', 20),
      record('b', 6),
      record('c', 6),
      record('d', 8),
      record('e', 6),
      record('f', 8),
    ]);
    expect(groups.map((group) => group.key)).toEqual(['1×d6', '1×d8', '1×d20']);
  });
});

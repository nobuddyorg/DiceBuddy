import { beforeEach, describe, expect, it, vi } from 'vitest';

import { customDie, standardDie, type Die, type Pool } from '@/engine/dice';
import {
  numericSumDistribution,
  probabilityAtLeast,
} from '@/engine/distribution';
import { rollOdds } from '@/engine/odds';
import type { RollRecord } from '@/storage/schema';

import {
  cachedRollOdds,
  diceGroups,
  groupAtLeast,
  rollRecord,
  showGrouped,
  signedFaces,
  worthSaving,
} from './rolls';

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
    // A modifier makes another pool: 2d6+1 is not grouped or cached with 2d6.
    expect(poolKey({ ...pool(6, 2), modifier: 1 })).toBe('2×d6+1');
    expect(poolKey({ ...pool(6, 2), modifier: -3 })).toBe('2×d6-3');
    expect(poolKey(pool(6, 2))).toBe('2×d6');
    // Dice taken away make another pool: 1d20-1d4 is not 1d20+1d4.
    expect(
      poolKey({
        entries: [
          { die: standardDie(20), count: 1 },
          { die: standardDie(4), count: 1, negative: true },
        ],
        modifier: 2,
      }),
    ).toBe('1×d20+-1×d4+2');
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

  it('keeps where a physical roll came from, and names it as its origin', async () => {
    const { rollRecord, rollOrigin } = await freshRolls();
    const d6 = standardDie(6);
    const record = rollRecord({
      ...base,
      source: 'manual',
      via: 'bluetooth',
      pool: pool(6),
      results: [{ die: d6, faceIndex: 4, face: 5 }],
    });
    expect(record).toMatchObject({ source: 'manual', via: 'bluetooth' });
    expect(rollOrigin(record)).toBe('bluetooth');
    expect(rollOrigin({ source: 'manual' })).toBe('manual');
    expect(rollOrigin({ source: 'shared' })).toBe('shared');
  });

  it('counts the modifier into the total, and keeps the faces as they fell', async () => {
    const { rollRecord, scoredRolls } = await freshRolls();
    const d10 = standardDie(10);
    const plusOne: Pool = { ...pool(10, 2), modifier: 1 };
    const record = rollRecord({
      ...base,
      pool: plusOne,
      results: [
        { die: d10, faceIndex: 5, face: 6 },
        { die: d10, faceIndex: 6, face: 7 },
      ],
    });
    expect(record.total).toBe(14);
    expect(record.pool).toEqual(plusOne);
    expect(record.dice.map((die) => die.face)).toEqual([6, 7]);
    // Luck reads the total against the shifted distribution: the middle of 3..21 is 12.
    const [scored] = scoredRolls([record]);
    expect(scored.total).toBe(14);
    expect(scored.distribution.min).toBe(3);
  });

  it('keeps where a physical roll came from, and names it as its origin', async () => {
    const { rollRecord, rollOrigin } = await freshRolls();
    const d6 = standardDie(6);
    const record = rollRecord({
      ...base,
      source: 'manual',
      via: 'camera',
      pool: pool(6),
      results: [{ die: d6, faceIndex: 4, face: 5 }],
    });
    expect(record).toMatchObject({ source: 'manual', via: 'camera' });
    expect(rollOrigin(record)).toBe('camera');
    expect(rollOrigin({ source: 'manual' })).toBe('manual');
    expect(rollOrigin({ source: 'shared' })).toBe('shared');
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

  it('carries a game master’s flag into the record', async () => {
    const { rollRecord } = await freshRolls();
    const d6 = standardDie(6);
    const record = rollRecord({
      ...base,
      pool: pool(6),
      results: [{ die: d6, faceIndex: 5, face: 6 }],
      cheat: 'forced',
    });
    expect(record.cheat).toBe('forced');
  });

  it('leaves steered rolls out of luck and the groups by pool', async () => {
    const { honestRolls, isCheated, rollsByPool, scoredRolls } =
      await freshRolls();
    const record = (id: string, cheat?: RollRecord['cheat']): RollRecord => ({
      ...base,
      id,
      pool: pool(6),
      dice: [{ dieId: 'd6', faceIndex: 5, face: 6 }],
      total: 6,
      ...(cheat ? { cheat } : {}),
    });
    const rolls = [
      record('a'),
      record('b', 'fudge'),
      record('c', 'forced'),
      record('d', 'loaded'),
      record('e', 'limited'),
    ];
    expect(rolls.map(isCheated)).toEqual([false, true, true, true, true]);
    expect(honestRolls(rolls).map((r) => r.id)).toEqual(['a']);
    expect(scoredRolls(rolls).map((s) => s.roll.id)).toEqual(['a']);
    expect(rollsByPool(rolls)[0].rolls.map((r) => r.id)).toEqual(['a']);
    expect(rollsByPool(rolls.slice(1))).toEqual([]);
  });
});

function record(pool: Pool, faces: (number | string)[]) {
  const dice: Die[] = pool.entries.flatMap((entry) =>
    Array.from({ length: entry.count }, () => entry.die),
  );
  return rollRecord({
    id: 'r',
    sessionId: 's',
    time: 1,
    pool,
    results: faces.map((face, index) => ({
      die: dice[index],
      faceIndex: dice[index].faces.indexOf(face),
      face,
    })),
    source: 'digital',
    hidden: false,
  });
}

const bigSet: Pool = {
  entries: [
    { die: standardDie(6), count: 5 },
    { die: standardDie(100), count: 22 },
    { die: standardDie(20), count: 20 },
  ],
};
const bigFaces = [
  ...[3, 4, 2, 5, 3],
  ...Array.from({ length: 22 }, (_, i) => [50, 60, 41][i % 3] + (i % 2)),
  ...Array.from({ length: 20 }, (_, i) => (i % 20) + 1),
];

describe('a roll by kind of die', () => {
  it('groups the dice of each pool entry with their subtotal', () => {
    const roll = record(bigSet, bigFaces);
    const groups = diceGroups(roll);
    expect(groups.map((group) => group.dice.length)).toEqual([5, 22, 20]);
    expect(groups.map((group) => group.subtotal)).toEqual([
      17,
      bigFaces.slice(5, 27).reduce((a, b) => a + b, 0),
      210,
    ]);
    expect(groups.reduce((sum, group) => sum + (group.subtotal ?? 0), 0)).toBe(
      roll.total,
    );
    expect(groups[1].dice.every((die) => die.dieId === 'd100')).toBe(true);
  });

  it('takes away the subtotal of dice taken away, so the subtotals add up to the total', () => {
    const d20MinusD4: Pool = {
      entries: [
        { die: standardDie(20), count: 1 },
        { die: standardDie(4), count: 2, negative: true },
      ],
      modifier: 1,
    };
    const roll = record(d20MinusD4, [15, 3, 1]);
    expect(roll.total).toBe(15 - 3 - 1 + 1);
    const [d20s, d4s] = diceGroups(roll);
    expect(d20s.subtotal).toBe(15);
    expect(d4s.subtotal).toBe(-4);
    expect(d4s.dice.map((die) => die.face)).toEqual([3, 1]);
    // −4 or more on −2d4: 2d4 showing 4 or less, 6 of 16.
    expect(groupAtLeast(d4s)).toBeCloseTo(6 / 16, 12);
    expect(signedFaces(roll)).toEqual([15, -3, -1]);
    expect(cachedRollOdds(roll)).toEqual(
      rollOdds(
        d20MinusD4,
        roll.dice.map((die) => die.face),
      ),
    );
    // A 0 taken away is 0, never -0.
    const zero = record(
      { entries: [{ die: customDie([0, 1]), count: 1, negative: true }] },
      [0],
    );
    expect(Object.is(diceGroups(zero)[0].subtotal, 0)).toBe(true);
    expect(Object.is(signedFaces(zero)[0], 0)).toBe(true);
    // Symbols stay as they are.
    expect(signedFaces(record(symbols, ['★']))).toEqual(['★']);
  });

  it('gives a symbol group no subtotal and no odds', () => {
    const star = customDie(['★', '☐']);
    const roll = record(
      {
        entries: [
          { die: star, count: 2 },
          { die: standardDie(6), count: 1 },
        ],
      },
      ['★', '☐', 4],
    );
    const [symbols, numbers] = diceGroups(roll);
    expect(symbols.subtotal).toBeUndefined();
    expect(groupAtLeast(symbols)).toBeUndefined();
    expect(numbers.subtotal).toBe(4);
    expect(groupAtLeast(numbers)).toBeCloseTo(0.5, 12);
  });

  it('tells how likely each group’s subtotal or more was', () => {
    const [d6s, d100s] = diceGroups(record(bigSet, bigFaces));
    expect(groupAtLeast(d6s)).toBeCloseTo(
      probabilityAtLeast(numericSumDistribution({ entries: [d6s.entry] }), 17),
      12,
    );
    expect(groupAtLeast(d100s)).toBeGreaterThan(0);
  });

  it('groups mixed pools and pools of more than ten dice', () => {
    expect(showGrouped(bigSet)).toBe(true);
    expect(showGrouped({ entries: [{ die: standardDie(6), count: 10 }] })).toBe(
      false,
    );
    expect(showGrouped({ entries: [{ die: standardDie(6), count: 11 }] })).toBe(
      true,
    );
    expect(
      showGrouped({
        entries: [
          { die: standardDie(6), count: 1 },
          { die: standardDie(8), count: 1 },
        ],
      }),
    ).toBe(true);
  });
});

describe('cached roll odds', () => {
  it('agree with the engine for sums and symbols', () => {
    const roll = record(bigSet, bigFaces);
    expect(cachedRollOdds(roll)).toEqual(
      rollOdds(
        roll.pool,
        roll.dice.map((die) => die.face),
      ),
    );
    const star = customDie(['★', '☐']);
    const symbols = record({ entries: [{ die: star, count: 2 }] }, ['★', '★']);
    expect(cachedRollOdds(symbols)).toEqual(rollOdds(symbols.pool, ['★', '★']));
    const modified = record({ ...pool(10, 2), modifier: -2 }, [6, 7]);
    expect(cachedRollOdds(modified)).toEqual(rollOdds(modified.pool, [6, 7]));
    expect(cachedRollOdds(modified)).toMatchObject({
      total: { value: 11 },
    });
  });
});

describe('the hint to save a set', () => {
  it('is offered for mixed sets and for more than five dice', () => {
    expect(worthSaving(bigSet)).toBe(true);
    expect(worthSaving({ entries: [{ die: standardDie(6), count: 5 }] })).toBe(
      false,
    );
    expect(worthSaving({ entries: [{ die: standardDie(6), count: 6 }] })).toBe(
      true,
    );
    expect(
      worthSaving({
        entries: [
          { die: standardDie(6), count: 1 },
          { die: standardDie(20), count: 1 },
        ],
      }),
    ).toBe(true);
    expect(worthSaving({ entries: [] })).toBe(false);
    expect(worthSaving({ ...pool(10, 2), modifier: 1 })).toBe(true);
    expect(worthSaving({ ...pool(10, 2), modifier: 0 })).toBe(false);
  });
});

describe('roll odds and groups, cached and mixed', () => {
  it('works the odds of a numeric roll out from the cached distribution', async () => {
    const { cachedRollOdds, cachedSumDistribution } = await freshRolls();
    const twoD6 = pool(6, 2);
    cachedSumDistribution(twoD6);
    expect(computed.count).toBe(1);
    const roll = {
      pool: twoD6,
      dice: [
        { dieId: 'd6', faceIndex: 2, face: 3 },
        { dieId: 'd6', faceIndex: 3, face: 4 },
      ],
    };
    expect(cachedRollOdds(roll)).toEqual(
      rollOdds(
        twoD6,
        roll.dice.map((die) => die.face),
      ),
    );
    // rollOdds above computed it once more; cachedRollOdds itself did not.
    expect(computed.count).toBe(2);
  });

  it('gives a group no subtotal when any of its dice shows a symbol', () => {
    const mixed = customDie([1, '★']);
    const [group] = diceGroups({
      pool: { entries: [{ die: mixed, count: 2 }] },
      dice: [
        { dieId: mixed.id, faceIndex: 0, face: 1 },
        { dieId: mixed.id, faceIndex: 1, face: '★' },
      ],
    });
    expect(group).not.toHaveProperty('subtotal');
    expect(groupAtLeast(group)).toBeUndefined();
  });
});

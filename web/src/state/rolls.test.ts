import { describe, expect, it } from 'vitest';

import { customDie, standardDie, type Die, type Pool } from '@/engine/dice';
import {
  numericSumDistribution,
  probabilityAtLeast,
} from '@/engine/distribution';
import { rollOdds } from '@/engine/odds';

import {
  cachedRollOdds,
  diceGroups,
  groupAtLeast,
  rollRecord,
  showGrouped,
  worthSaving,
} from './rolls';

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
  });
});

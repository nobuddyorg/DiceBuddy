import { describe, expect, it } from 'vitest';

import { customDie, standardDie } from '@/engine/dice';

import {
  isDiceSet,
  isFace,
  isNamedDie,
  isPlayer,
  isPool,
  isRoll,
  isSavedPool,
  isSession,
  recordsValid,
} from './validate';

const d6 = standardDie(6);

const roll = {
  id: 'r1',
  sessionId: 's1',
  time: 1,
  pool: { entries: [{ die: d6, count: 2 }], modifier: 1 },
  dice: [
    { dieId: 'd6', faceIndex: 0, face: 1 },
    { dieId: 'd6', faceIndex: 5, face: 6 },
  ],
  total: 8,
  source: 'digital',
  hidden: false,
};

const session = {
  id: 's1',
  name: 'Friday',
  createdAt: 1,
  kind: 'play',
  passAndPlay: false,
};

const player = {
  id: 'p1',
  sessionId: 's1',
  name: 'Ana',
  colour: '#0072b2',
  order: 1,
};

const savedPool = { id: 'f1', name: 'Fireball', notation: '8d6', createdAt: 1 };

const namedDie = {
  id: 'named:red',
  name: 'Red',
  colour: '#f00',
  faces: [1, 2, 3],
  createdAt: 1,
  jailed: false,
};

const diceSet = { id: 'set:a', name: 'Blue set', colour: '#00f', createdAt: 1 };

/** The record with one field changed, or taken out when `value` is undefined. */
function changed(
  record: Record<string, unknown>,
  field: string,
  value: unknown,
): Record<string, unknown> {
  const copy = { ...record, [field]: value };
  if (value === undefined) delete copy[field];
  return copy;
}

describe('faces', () => {
  it('takes whole numbers up to a million either way, and labels', () => {
    for (const face of [0, 1, -1, 1_000_000, -1_000_000, '★', ''])
      expect(isFace(face), String(face)).toBe(true);
    for (const face of [1_000_001, -1_000_001, 1.5, NaN, null, true, [1]])
      expect(isFace(face), String(face)).toBe(false);
  });
});

describe('pools', () => {
  it('takes pools the notation could have written', () => {
    expect(isPool({ entries: [] })).toBe(true);
    expect(isPool(roll.pool)).toBe(true);
    expect(isPool({ entries: [{ die: standardDie(1000), count: 100 }] })).toBe(
      true,
    );
    expect(
      isPool({
        entries: [{ die: { ...customDie(['★', 2]), name: 'Odd' }, count: 1 }],
        modifier: -1000,
      }),
    ).toBe(true);
    // Dice taken away (1d20-1d4).
    expect(
      isPool({
        entries: [
          { die: standardDie(20), count: 1 },
          { die: standardDie(4), count: 1, negative: true },
        ],
      }),
    ).toBe(true);
  });

  it('refuses anything else', () => {
    const entry = { die: d6, count: 1 };
    for (const pool of [
      undefined,
      [],
      { entries: {} },
      { entries: [null] },
      { entries: [{ count: 1 }] },
      { entries: [{ die: { faces: [1, 2] }, count: 1 }] },
      { entries: [{ die: { id: 'x', faces: [] }, count: 1 }] },
      { entries: [{ die: { id: 'x', faces: {} }, count: 1 }] },
      { entries: [{ die: { id: 'x', faces: [1, 2.5] }, count: 1 }] },
      { entries: [{ die: { id: 'x', faces: [1, 2], name: 3 }, count: 1 }] },
      {
        entries: [
          {
            die: { id: 'x', faces: Array.from({ length: 1001 }, () => 1) },
            count: 1,
          },
        ],
      },
      { entries: [{ die: d6, count: 0 }] },
      { entries: [{ die: d6, count: 101 }] },
      { entries: [{ die: d6, count: 1.5 }] },
      {
        entries: [
          { die: d6, count: 60 },
          { die: standardDie(4), count: 41 },
        ],
      },
      { entries: [entry], modifier: 1001 },
      { entries: [entry], modifier: -1001 },
      { entries: [entry], modifier: '1' },
      // Only `true` marks dice taken away, and only numeric pools take any away.
      { entries: [{ ...entry, negative: false }] },
      { entries: [{ ...entry, negative: 'yes' }] },
      { entries: [{ die: customDie(['★', 2]), count: 1, negative: true }] },
      {
        entries: [
          { die: customDie(['★', 2]), count: 1 },
          { ...entry, negative: true },
        ],
      },
      // Totals a million apart: no distribution of them fits in memory.
      { entries: [{ die: customDie([1, 1_000_000]), count: 1 }] },
    ])
      expect(isPool(pool), JSON.stringify(pool)).toBe(false);
  });
});

describe('rolls', () => {
  it('takes a roll with one outcome per die, each a face the die has', () => {
    expect(isRoll(roll)).toBe(true);
    expect(isRoll({ ...roll, playerId: 'p1', hidden: true })).toBe(true);
    // Fields added later are optional: the total, and the player.
    expect(isRoll(changed(roll, 'total', undefined))).toBe(true);
  });

  it('refuses a roll the pages could not show', () => {
    expect(isRoll(null)).toBe(false);
    expect(isRoll([roll])).toBe(false);
    for (const [field, value] of [
      ['id', undefined],
      ['id', 1],
      ['sessionId', undefined],
      ['source', undefined],
      ['playerId', 1],
      ['time', undefined],
      ['time', '1'],
      ['time', Infinity],
      ['hidden', undefined],
      ['hidden', 'no'],
      ['pool', undefined],
      ['pool', { entries: [{ die: d6, count: 0 }] }],
      ['dice', undefined],
      ['dice', {}],
      ['dice', [roll.dice[0]]],
      ['dice', [...roll.dice, roll.dice[0]]],
      ['dice', [roll.dice[0], null]],
      ['dice', [roll.dice[0], { faceIndex: 6, face: 6 }]],
      ['dice', [roll.dice[0], { faceIndex: -1, face: 6 }]],
      ['dice', [roll.dice[0], { faceIndex: 0.5, face: 6 }]],
      ['dice', [roll.dice[0], { faceIndex: 5 }]],
    ] as const)
      expect(isRoll(changed(roll, field, value)), `${field}`).toBe(false);
  });

  it('checks each outcome against its own die', () => {
    const pool = {
      entries: [
        { die: standardDie(20), count: 1 },
        { die: d6, count: 1 },
      ],
    };
    const outcome = (faceIndex: number) => ({ faceIndex, face: faceIndex + 1 });
    expect(isRoll({ ...roll, pool, dice: [outcome(19), outcome(5)] })).toBe(
      true,
    );
    expect(isRoll({ ...roll, pool, dice: [outcome(5), outcome(19)] })).toBe(
      false,
    );
  });
});

describe('the other records', () => {
  it('takes them with the fields the app reads', () => {
    expect(isSession(session)).toBe(true);
    expect(
      isSession({
        ...session,
        kind: 'bench',
        benchDieId: 'd6',
        activePlayerId: 'p1',
      }),
    ).toBe(true);
    expect(isPlayer(player)).toBe(true);
    expect(isSavedPool(savedPool)).toBe(true);
    expect(isNamedDie(namedDie)).toBe(true);
    expect(
      isNamedDie({
        ...namedDie,
        faces: ['★', 2, 3],
        weights: [1, 0, 1000],
        setId: 'set:a',
      }),
    ).toBe(true);
    expect(isDiceSet(diceSet)).toBe(true);
  });

  it('refuses them with a field missing or of the wrong kind', () => {
    const cases: [
      (value: unknown) => boolean,
      Record<string, unknown>,
      [string, unknown][],
    ][] = [
      [
        isSession,
        session,
        [
          ['id', undefined],
          ['name', 1],
          ['createdAt', undefined],
          ['createdAt', NaN],
          ['kind', 'other'],
          ['passAndPlay', undefined],
          ['benchDieId', 1],
          ['activePlayerId', 1],
        ],
      ],
      [
        isPlayer,
        player,
        [
          ['id', undefined],
          ['sessionId', undefined],
          ['name', undefined],
          ['colour', undefined],
          ['order', '1'],
        ],
      ],
      [
        isSavedPool,
        savedPool,
        [
          ['id', undefined],
          ['name', undefined],
          ['notation', 8],
          ['createdAt', undefined],
        ],
      ],
      [
        isNamedDie,
        namedDie,
        [
          ['id', undefined],
          ['name', undefined],
          ['colour', undefined],
          ['createdAt', undefined],
          ['jailed', 'no'],
          ['faces', undefined],
          ['faces', []],
          ['faces', [1, 2_000_000]],
          ['setId', 1],
          ['weights', {}],
          ['weights', [1, 1]],
          ['weights', [1, -1, 1]],
          ['weights', [0, 0, 0]],
        ],
      ],
      [
        isDiceSet,
        diceSet,
        [
          ['id', undefined],
          ['name', undefined],
          ['colour', undefined],
          ['createdAt', undefined],
        ],
      ],
    ];
    for (const [check, record, changes] of cases) {
      expect(check(null)).toBe(false);
      expect(check([record])).toBe(false);
      for (const [field, value] of changes)
        expect(check(changed(record, field, value)), field).toBe(false);
    }
  });
});

describe('a whole export', () => {
  const lists = {
    pools: [savedPool],
    sessions: [session],
    rolls: [roll],
    dice: [namedDie],
    players: [player],
    sets: [diceSet],
  };

  it('is valid when every record of every list is', () => {
    expect(recordsValid(lists)).toBe(true);
    expect(
      recordsValid({
        pools: [],
        sessions: [],
        rolls: [],
        dice: [],
        players: [],
        sets: [],
      }),
    ).toBe(true);
  });

  it('is not when one record of any list is broken', () => {
    for (const list of Object.keys(lists))
      expect(
        recordsValid({
          ...lists,
          [list]: [...lists[list as keyof typeof lists], { id: 'x' }],
        }),
        list,
      ).toBe(false);
  });
});

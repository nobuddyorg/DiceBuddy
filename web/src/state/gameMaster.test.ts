import { describe, expect, it } from 'vitest';

import { customDie, standardDie, type Pool } from '@/engine/dice';
import { seededSource, type RandomSource } from '@/engine/random';
import type {
  GameMasterSetup,
  NamedDieRecord,
  RollRecord,
} from '@/storage/schema';

import {
  clearQueue,
  enqueue,
  facesForTotal,
  fudgedRoll,
  gameMasterRoll,
  hasLimit,
  limitProblem,
  loadedDice,
  MAX_QUEUE,
  setLimit,
  steeredDice,
  steeringFor,
} from './gameMaster';
import { poolKey } from './rolls';

const d6 = standardDie(6);
const d20 = standardDie(20);
const twoD6: Pool = { entries: [{ die: d6, count: 2 }] };
const oneD20: Pool = { entries: [{ die: d20, count: 1 }] };
const empty: GameMasterSetup = { pools: {} };

function scripted(values: number[]): RandomSource {
  return { name: 'scripted', nextUint32: () => values.shift() as number };
}

function namedRecord(
  weights: number[] | undefined,
  faces = [1, 2, 3],
): NamedDieRecord {
  return {
    id: 'named:x',
    name: 'Lucky',
    colour: '#000',
    faces,
    createdAt: 0,
    jailed: false,
    ...(weights ? { weights } : {}),
  };
}

describe('loadedDice', () => {
  it('keeps the weights of loaded dice only: valid and not all equal', () => {
    const loaded = loadedDice([
      namedRecord([1, 2, 3]),
      { ...namedRecord([2, 2, 2]), id: 'named:fair' },
      { ...namedRecord(undefined), id: 'named:old' },
      { ...namedRecord([1, 2]), id: 'named:broken' },
    ]);
    expect([...loaded]).toEqual([['named:x', [1, 2, 3]]]);
  });
});

describe('the queue of forced results', () => {
  it('adds results per pool, oldest first, and clears them', () => {
    let setup = enqueue(empty, twoD6, [5, 5]);
    setup = enqueue(setup, twoD6, [0, 0]);
    setup = enqueue(setup, oneD20, [19]);
    expect(steeringFor(setup, twoD6)).toEqual({
      next: [
        [5, 5],
        [0, 0],
      ],
    });
    expect(steeringFor(setup, oneD20)).toEqual({ next: [[19]] });
    const cleared = clearQueue(setup, twoD6);
    expect(steeringFor(cleared, twoD6)).toBeUndefined();
    expect(Object.keys(cleared.pools)).toEqual([poolKey(oneD20)]);
    expect(clearQueue(empty, twoD6)).toBe(empty);
  });

  it('takes no more than MAX_QUEUE results', () => {
    let setup = empty;
    for (let i = 0; i < MAX_QUEUE; i++) setup = enqueue(setup, oneD20, [i]);
    expect(steeringFor(setup, oneD20)?.next).toHaveLength(MAX_QUEUE);
    expect(enqueue(setup, oneD20, [0])).toBe(setup);
  });

  it('keeps a limit when the queue is cleared', () => {
    const limited = setLimit(enqueue(empty, twoD6, [1, 1]), twoD6, { min: 4 });
    expect(steeringFor(clearQueue(limited, twoD6), twoD6)).toEqual({
      next: [],
      min: 4,
    });
  });
});

describe('range limits', () => {
  it('sets and removes a limit, keeping the queue', () => {
    const queued = enqueue(empty, twoD6, [2, 3]);
    const limited = setLimit(queued, twoD6, { allowed: { d6: [4, 5] } });
    expect(steeringFor(limited, twoD6)).toEqual({
      next: [[2, 3]],
      allowed: { d6: [4, 5] },
    });
    expect(steeringFor(setLimit(limited, twoD6, undefined), twoD6)).toEqual({
      next: [[2, 3]],
    });
    expect(setLimit(empty, twoD6, undefined)).toEqual(empty);
    expect(steeringFor(setLimit(empty, twoD6, { max: 9 }), twoD6)).toEqual({
      next: [],
      max: 9,
    });
  });

  it('knows whether there is a limit', () => {
    expect(hasLimit(undefined)).toBe(false);
    expect(hasLimit({})).toBe(false);
    expect(hasLimit({ allowed: {} })).toBe(true);
    expect(hasLimit({ min: 1 })).toBe(true);
    expect(hasLimit({ max: 1 })).toBe(true);
  });

  it('weighs each die by its loading and zeroes the faces not allowed', () => {
    const pool: Pool = {
      entries: [
        { die: d6, count: 1 },
        { die: customDie([1, 2, 3]), count: 1 },
      ],
    };
    const loaded = new Map([['custom:[1,2,3]', [3, 2, 1]]]);
    expect(
      steeredDice(pool, loaded, { d6: [0, 5] }).map((d) => d.weights),
    ).toEqual([
      [1, 0, 0, 0, 0, 1],
      [3, 2, 1],
    ]);
    expect(steeredDice(pool, new Map()).map((d) => d.weights)).toEqual([
      [1, 1, 1, 1, 1, 1],
      [1, 1, 1],
    ]);
  });

  it('refuses a limit that allows nothing, or one too big to work out', () => {
    const none = new Map<string, number[]>();
    expect(limitProblem(twoD6, { allowed: { d6: [] } }, none)).toBe(
      'impossible',
    );
    expect(limitProblem(twoD6, { allowed: { d6: [0] } }, none)).toBeUndefined();
    // One kind of die with nothing allowed is enough to allow no roll.
    const mixed: Pool = {
      entries: [
        { die: d6, count: 1 },
        { die: d20, count: 1 },
      ],
    };
    expect(limitProblem(mixed, { allowed: { d6: [] } }, none)).toBe(
      'impossible',
    );
    expect(limitProblem(twoD6, { min: 13 }, none)).toBe('impossible');
    expect(limitProblem(twoD6, { max: 1 }, none)).toBe('impossible');
    expect(limitProblem(twoD6, { min: 12 }, none)).toBeUndefined();
    expect(limitProblem(twoD6, { max: 2 }, none)).toBeUndefined();
    // The loading counts: a face of weight 0 cannot make up the total either.
    const loaded = new Map([['d6', [0, 1, 1, 1, 1, 1]]]);
    expect(limitProblem(twoD6, { max: 3 }, loaded)).toBe('impossible');
    const huge: Pool = { entries: [{ die: standardDie(100), count: 100 }] };
    expect(limitProblem(huge, { min: 200 }, none)).toBe('tooLarge');
    expect(
      limitProblem(huge, { allowed: { d100: [50] } }, none),
    ).toBeUndefined();
  });

  it('has no total to bound for symbol dice: only their faces count', () => {
    const pool: Pool = {
      entries: [{ die: customDie(['★', '☐']), count: 2 }],
    };
    expect(limitProblem(pool, { min: 50 }, new Map())).toBeUndefined();
    const setup = setLimit(empty, pool, {
      min: 50,
      allowed: { 'custom:[★,☐]': [1] },
    });
    const roll = gameMasterRoll(pool, setup, new Map(), seededSource(3));
    expect(roll.results.map((r) => r.face)).toEqual(['☐', '☐']);
    expect(roll.cheat).toBe('limited');
  });
});

describe('gameMasterRoll', () => {
  it('rolls fairly without a set-up', () => {
    const roll = gameMasterRoll(twoD6, empty, new Map(), scripted([1, 4]));
    expect(roll.results.map((r) => r.face)).toEqual([2, 5]);
    expect(roll.cheat).toBeUndefined();
    expect(roll.setup).toBe(empty);
  });

  it('uses up the next forced result first, before any limit', () => {
    const setup = setLimit(
      enqueue(enqueue(empty, twoD6, [5, 4]), twoD6, [0, 0]),
      twoD6,
      { min: 10 },
    );
    const first = gameMasterRoll(twoD6, setup, new Map(), seededSource(1));
    expect(first.results).toEqual([
      { die: d6, faceIndex: 5, face: 6 },
      { die: d6, faceIndex: 4, face: 5 },
    ]);
    expect(first.cheat).toBe('forced');
    expect(steeringFor(first.setup, twoD6)?.next).toEqual([[0, 0]]);
    const second = gameMasterRoll(
      twoD6,
      first.setup,
      new Map(),
      seededSource(1),
    );
    expect(second.results.map((r) => r.face)).toEqual([1, 1]);
    expect(steeringFor(second.setup, twoD6)).toEqual({ next: [], min: 10 });
    const third = gameMasterRoll(
      twoD6,
      second.setup,
      new Map(),
      seededSource(1),
    );
    expect(third.cheat).toBe('limited');
    expect(
      third.results.reduce((s, r) => s + (r.face as number), 0),
    ).toBeGreaterThanOrEqual(10);
    expect(third.setup).toBe(second.setup);
  });

  it('skips a forced result that no longer fits the dice', () => {
    const tooMany = enqueue(empty, oneD20, [3, 3]);
    const outOfRange = enqueue(empty, oneD20, [20]);
    for (const setup of [tooMany, outOfRange]) {
      const roll = gameMasterRoll(oneD20, setup, new Map(), scripted([7]));
      expect(roll.results.map((r) => r.face)).toEqual([8]);
      expect(roll.cheat).toBeUndefined();
      expect(roll.setup).toEqual(empty);
    }
    const lastFace = gameMasterRoll(
      oneD20,
      enqueue(empty, oneD20, [19]),
      new Map(),
      scripted([]),
    );
    expect(lastFace.results.map((r) => r.face)).toEqual([20]);
  });

  it('skips a forced result any of whose faces no longer fits', () => {
    const twoD20: Pool = { entries: [{ die: d20, count: 2 }] };
    const roll = gameMasterRoll(
      twoD20,
      enqueue(empty, twoD20, [3, 20]),
      new Map(),
      scripted([7, 8]),
    );
    expect(roll.results.map((r) => r.face)).toEqual([8, 9]);
    expect(roll.cheat).toBeUndefined();
  });

  it('only shows allowed faces under a per-die limit', () => {
    const setup = setLimit(empty, oneD20, { allowed: { d20: [9, 19] } });
    const source = seededSource(5);
    const faces = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const roll = gameMasterRoll(oneD20, setup, new Map(), source);
      expect(roll.cheat).toBe('limited');
      faces.add(roll.results[0].face as number);
    }
    expect([...faces].sort((a, b) => a - b)).toEqual([10, 20]);
  });

  it('draws loaded dice by their weights, flagged as loaded', () => {
    const loaded = new Map([['d6', [0, 0, 0, 0, 0, 1]]]);
    const roll = gameMasterRoll(twoD6, empty, loaded, seededSource(9));
    expect(roll.results.map((r) => r.face)).toEqual([6, 6]);
    expect(roll.cheat).toBe('loaded');
    // A loaded die under a limit is a limited roll.
    const limited = gameMasterRoll(
      twoD6,
      setLimit(empty, twoD6, { max: 12 }),
      loaded,
      seededSource(9),
    );
    expect(limited.cheat).toBe('limited');
    // One loaded die among plain ones is enough.
    const mixed: Pool = {
      entries: [
        { die: d6, count: 1 },
        { die: d20, count: 1 },
      ],
    };
    const some = gameMasterRoll(mixed, empty, loaded, seededSource(9));
    expect(some.cheat).toBe('loaded');
    expect(some.results[0].face).toBe(6);
  });

  it('falls back to a fair roll when loading has made the limit impossible', () => {
    const setup = setLimit(empty, oneD20, { allowed: { d20: [0] } });
    const loaded = new Map([['d20', [0, ...new Array<number>(19).fill(1)]]]);
    const roll = gameMasterRoll(oneD20, setup, loaded, scripted([4]));
    expect(roll.results.map((r) => r.face)).toEqual([5]);
    expect(roll.cheat).toBeUndefined();
  });
});

describe('facesForTotal', () => {
  it('picks faces that make the total', () => {
    const source = seededSource(11);
    for (let total = 2; total <= 12; total++) {
      const faces = facesForTotal(twoD6, total, source) as number[];
      expect(faces[0] + faces[1] + 2).toBe(total);
    }
  });

  it('has none for a total out of reach', () => {
    expect(facesForTotal(twoD6, 13, seededSource(1))).toBeUndefined();
    expect(facesForTotal(twoD6, 1, seededSource(1))).toBeUndefined();
  });
});

describe('fudgedRoll', () => {
  const roll: RollRecord = {
    id: 'r',
    sessionId: 's',
    time: 1,
    pool: twoD6,
    dice: [
      { dieId: 'd6', faceIndex: 0, face: 1 },
      { dieId: 'd6', faceIndex: 1, face: 2 },
    ],
    total: 3,
    source: 'digital',
    hidden: true,
  };

  it('shows the chosen faces and keeps what really fell', () => {
    const fudged = fudgedRoll(roll, [5, 4]);
    expect(fudged).toEqual({
      ...roll,
      dice: [
        { dieId: 'd6', faceIndex: 5, face: 6 },
        { dieId: 'd6', faceIndex: 4, face: 5 },
      ],
      total: 11,
      cheat: 'fudge',
      fudgedFrom: roll.dice,
    });
    // Fudged again, what really fell stays the first roll's.
    expect(fudgedRoll(fudged, [2, 2]).fudgedFrom).toEqual(roll.dice);
  });

  it('leaves a roll alone when nothing changes', () => {
    expect(fudgedRoll(roll, [0, 1])).toBe(roll);
    expect(fudgedRoll(roll, [0, 2]).cheat).toBe('fudge');
    expect(fudgedRoll(roll, [1, 1]).cheat).toBe('fudge');
  });

  it('has no total for symbol dice', () => {
    const coin = customDie(['heads', 'tails']);
    const symbols: RollRecord = {
      ...roll,
      pool: { entries: [{ die: coin, count: 1 }] },
      dice: [{ dieId: coin.id, faceIndex: 0, face: 'heads' }],
      total: undefined,
    };
    const { total, ...rest } = symbols;
    expect(total).toBeUndefined();
    const fudged = fudgedRoll(rest, [1]);
    expect(fudged.dice).toEqual([
      { dieId: coin.id, faceIndex: 1, face: 'tails' },
    ]);
    expect('total' in fudged).toBe(false);
  });
});

describe('pools with a flat modifier', () => {
  const twoD6Plus1: Pool = { entries: [{ die: d6, count: 2 }], modifier: 1 };
  const d6Plus10: Pool = { entries: [{ die: d6, count: 1 }], modifier: 10 };
  const none = new Map<string, number[]>();

  it('keep a queue of their own: 2d6+1 is not 2d6', () => {
    const setup = enqueue(empty, twoD6Plus1, [5, 5]);
    expect(steeringFor(setup, twoD6)).toBeUndefined();
    expect(Object.keys(setup.pools)).toEqual(['2×d6+1']);
    // Forced faces are the dice alone; the modifier is added to the total as for any roll.
    const roll = gameMasterRoll(twoD6Plus1, setup, none, seededSource(1));
    expect(roll.results.map((r) => r.face)).toEqual([6, 6]);
    expect(roll.cheat).toBe('forced');
  });

  it('bound the total the table sees, modifier included', () => {
    expect(limitProblem(d6Plus10, { min: 17 }, none)).toBe('impossible');
    expect(limitProblem(d6Plus10, { min: 16 }, none)).toBeUndefined();
    expect(limitProblem(d6Plus10, { max: 10 }, none)).toBe('impossible');
    const setup = setLimit(empty, d6Plus10, { min: 15 });
    const source = seededSource(85);
    const faces = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const roll = gameMasterRoll(d6Plus10, setup, none, source);
      expect(roll.cheat).toBe('limited');
      faces.add(roll.results[0].face as number);
    }
    expect([...faces].sort()).toEqual([5, 6]);
  });

  it('pick faces for a total that includes the modifier', () => {
    expect(facesForTotal(twoD6Plus1, 13, seededSource(1))).toEqual([5, 5]);
    expect(facesForTotal(twoD6Plus1, 3, seededSource(1))).toEqual([0, 0]);
    expect(facesForTotal(twoD6Plus1, 14, seededSource(1))).toBeUndefined();
    expect(facesForTotal(twoD6Plus1, 2, seededSource(1))).toBeUndefined();
  });

  it('roll loaded dice by their weights, with the limit on the shown total', () => {
    const loaded = new Map([['d6', [0, 0, 0, 0, 0, 1]]]);
    const d6Plus2: Pool = { entries: [{ die: d6, count: 1 }], modifier: 2 };
    expect(
      gameMasterRoll(d6Plus2, empty, loaded, seededSource(1)).results[0].face,
    ).toBe(6);
    expect(limitProblem(d6Plus2, { max: 8 }, loaded)).toBeUndefined();
    expect(limitProblem(d6Plus2, { max: 7 }, loaded)).toBe('impossible');
  });

  it('give a fudged roll the total with the modifier', () => {
    const roll: RollRecord = {
      id: 'r',
      sessionId: 's',
      time: 1,
      pool: twoD6Plus1,
      dice: [
        { dieId: 'd6', faceIndex: 0, face: 1 },
        { dieId: 'd6', faceIndex: 0, face: 1 },
      ],
      total: 3,
      source: 'digital',
      hidden: true,
    };
    expect(fudgedRoll(roll, [5, 4]).total).toBe(12);
  });
});

describe('pools that take dice away', () => {
  const d4 = standardDie(4);
  // 1d20-1d4: the d4's face counts negative in every total.
  const d20MinusD4: Pool = {
    entries: [
      { die: d20, count: 1 },
      { die: d4, count: 1, negative: true },
    ],
  };
  const none = new Map<string, number[]>();

  it('marks the dice taken away for a steered roll', () => {
    expect(steeredDice(d20MinusD4, none).map((die) => die.negative)).toEqual([
      undefined,
      true,
    ]);
  });

  it('keys a pool apart from the same dice added', () => {
    const added: Pool = {
      entries: [
        { die: d20, count: 1 },
        { die: d4, count: 1 },
      ],
    };
    expect(poolKey(d20MinusD4)).toBe('1×d20+-1×d4');
    expect(poolKey(d20MinusD4)).not.toBe(poolKey(added));
  });

  it('picks faces that make the total, below 0 too', () => {
    const source = seededSource(5);
    for (let total = -3; total <= 19; total++) {
      const faces = facesForTotal(d20MinusD4, total, source) as number[];
      expect(faces[0] + 1 - (faces[1] + 1)).toBe(total);
    }
    expect(facesForTotal(d20MinusD4, 20, source)).toBeUndefined();
    expect(facesForTotal(d20MinusD4, -4, source)).toBeUndefined();
  });

  it('keeps a limited total within its bounds', () => {
    const setup = setLimit(empty, d20MinusD4, { max: 0 });
    const source = seededSource(9);
    for (let i = 0; i < 50; i++) {
      const roll = gameMasterRoll(d20MinusD4, setup, none, source);
      expect(roll.cheat).toBe('limited');
      const [high, low] = roll.results.map((r) => r.face as number);
      expect(high - low).toBeLessThanOrEqual(0);
    }
    expect(limitProblem(d20MinusD4, { min: 20 }, none)).toBe('impossible');
    expect(limitProblem(d20MinusD4, { max: -3 }, none)).toBeUndefined();
  });

  it('takes the fudged faces away in the total', () => {
    const roll: RollRecord = {
      id: 'r',
      sessionId: 's',
      time: 1,
      pool: d20MinusD4,
      dice: [
        { dieId: 'd20', faceIndex: 9, face: 10 },
        { dieId: 'd4', faceIndex: 0, face: 1 },
      ],
      total: 9,
      source: 'digital',
      hidden: true,
    };
    expect(fudgedRoll(roll, [19, 3]).total).toBe(20 - 4);
  });
});

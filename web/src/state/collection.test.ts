import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { Die } from '@/engine/dice';
import { sequentialTest } from '@/engine/sequential';
import type {
  DiceSetRecord,
  NamedDieRecord,
  RollRecord,
  SessionRecord,
} from '@/storage/schema';

import {
  collectionGroups,
  dieWithFaces,
  lookupFor,
  luckiestDie,
  namedDie,
  mostTestedSet,
  oneOf,
  PHOTO_MAX_SIDE,
  photoSize,
  RANKED_MIN_ROLLS,
  setNotation,
  trackRecord,
  uniqueName,
  type TrackRecord,
} from './collection';
import { dieLuck } from './evaluation';
import { rollRecord } from './rolls';

const named = (
  id: string,
  extra: Partial<NamedDieRecord> = {},
): NamedDieRecord => ({
  id: `named:${id}`,
  name: id,
  colour: '#f00',
  faces: [1, 2, 3, 4, 5, 6],
  createdAt: 1,
  jailed: false,
  ...extra,
});
const set = (id: string): DiceSetRecord => ({
  id: `set:${id}`,
  name: id,
  colour: '#00f',
  createdAt: 1,
});
const asDie = (record: NamedDieRecord): Die => ({
  id: record.id,
  name: record.name,
  faces: record.faces,
});

function roll(
  id: string,
  sessionId: string,
  die: Die,
  faceIndex: number,
  source: RollRecord['source'] = 'manual',
): RollRecord {
  return rollRecord({
    id,
    sessionId,
    time: Number(id.replace(/\D/g, '')) || 0,
    pool: { entries: [{ die, count: 1 }] },
    results: [{ die, faceIndex, face: die.faces[faceIndex] }],
    source,
    hidden: false,
  });
}

const play: SessionRecord = {
  id: 'play',
  name: 'Play',
  createdAt: 0,
  kind: 'play',
  passAndPlay: false,
};

describe('a photo’s size', () => {
  it('keeps a small photo as it is', () => {
    expect(photoSize(300, 200)).toEqual({ width: 300, height: 200 });
    expect(photoSize(PHOTO_MAX_SIDE, 10)).toEqual({
      width: PHOTO_MAX_SIDE,
      height: 10,
    });
  });

  it('scales a large one to the longest side, keeping its shape', () => {
    expect(PHOTO_MAX_SIDE).toBe(512);
    expect(photoSize(4032, 3024)).toEqual({ width: 512, height: 384 });
    expect(photoSize(3024, 4032)).toEqual({ width: 384, height: 512 });
    expect(photoSize(1000, 1000, 100)).toEqual({ width: 100, height: 100 });
    expect(photoSize(1025, 513)).toEqual({ width: 512, height: 256 });
  });

  it('never makes a side smaller than a pixel', () => {
    expect(photoSize(10_000, 1)).toEqual({ width: 512, height: 1 });
    expect(photoSize(1, 10_000)).toEqual({ width: 1, height: 512 });
  });

  it('always fits, never grows, and keeps the shape within a pixel', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 20_000 }),
        fc.integer({ min: 1, max: 20_000 }),
        (width, height) => {
          const size = photoSize(width, height);
          expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(512);
          expect(size.width).toBeLessThanOrEqual(width);
          expect(size.height).toBeLessThanOrEqual(height);
          const scale = Math.min(1, 512 / Math.max(width, height));
          expect(Math.abs(size.width - width * scale)).toBeLessThanOrEqual(1);
          expect(Math.abs(size.height - height * scale)).toBeLessThanOrEqual(1);
        },
      ),
    );
  });
});

describe('the collection’s groups', () => {
  it('puts each die in its set and the rest among the single dice', () => {
    const ruby = set('ruby');
    const jade = set('jade');
    const a = named('a', { setId: ruby.id });
    const b = named('b');
    const c = named('c', { setId: ruby.id });
    const lost = named('lost', { setId: 'set:gone' });
    expect(collectionGroups([ruby, jade], [a, b, c, lost])).toEqual({
      sets: [
        { set: ruby, dice: [a, c] },
        { set: jade, dice: [] },
      ],
      singles: [b, lost],
    });
    expect(collectionGroups([], [a])).toEqual({ sets: [], singles: [a] });
  });
});

describe('a pick from the collection', () => {
  it('rolls one die once', () => {
    expect(oneOf(named('Red d20'))).toBe('1{Red d20}');
  });

  it('rolls one of each of a set’s dice, leaving the jailed ones out', () => {
    expect(
      setNotation([
        named('Ruby d4'),
        named('Ruby d6', { jailed: true }),
        named('Ruby d20'),
      ]),
    ).toBe('1{Ruby d4}+1{Ruby d20}');
    expect(setNotation([named('x', { jailed: true })])).toBeUndefined();
    expect(setNotation([])).toBeUndefined();
  });

  it('is named so no two dice share a name', () => {
    expect(uniqueName('Ruby d6', [])).toBe('Ruby d6');
    expect(uniqueName('Ruby d6', ['Ruby d4'])).toBe('Ruby d6');
    expect(uniqueName('Ruby d6', ['ruby D6'])).toBe('Ruby d6 2');
    expect(uniqueName('Ruby d6', ['Ruby d6', 'Ruby d6 2'])).toBe('Ruby d6 3');
  });
});

describe('a die’s track record', () => {
  const red = named('red');
  const die = asDie(red);
  const bench: SessionRecord = {
    ...play,
    id: 'bench',
    kind: 'bench',
    benchDieId: red.id,
  };

  it('is empty before the die was rolled', () => {
    expect(trackRecord(red, [], [play])).toEqual({
      rolls: 0,
      tested: 0,
      verdict: undefined,
      luck: undefined,
    });
  });

  it('counts every roll, tests the real ones, and scores its luck', () => {
    const rolls = [
      roll('r1', 'play', die, 5),
      roll('r2', 'bench', die, 0),
      roll('r3', 'play', die, 2, 'digital'),
      roll('r4', 'play', asDie(named('blue')), 1),
    ];
    const record = trackRecord(red, rolls, [play, bench]);
    expect(record).toEqual({
      rolls: 3,
      tested: 2,
      verdict: sequentialTest([5, 0], 6).verdict,
      luck: dieLuck(rolls, red.id)!.percentile,
    });
    expect(record.verdict).toBe('keepRolling');
  });

  it('calls a die that always shows one face biased', () => {
    const rolls = Array.from({ length: 60 }, (_, i) =>
      roll(`r${i}`, 'play', die, 5),
    );
    expect(trackRecord(red, rolls, [play]).verdict).toBe('biased');
  });

  it('has no luck for a symbol die', () => {
    const symbols = named('stars', { faces: ['★', '☐'] });
    const rolls = [roll('r1', 'play', asDie(symbols), 0)];
    expect(trackRecord(symbols, rolls, [play])).toMatchObject({
      rolls: 1,
      tested: 1,
      luck: undefined,
    });
  });
});

describe('the highlights', () => {
  const record = (rolls: number, luck?: number, tested = 0): TrackRecord => ({
    rolls,
    tested,
    luck,
  });
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((id) => named(id));

  it('name the luckiest die among those rolled often enough', () => {
    const records = new Map([
      [a.id, record(RANKED_MIN_ROLLS, 0.6)],
      [b.id, record(RANKED_MIN_ROLLS - 1, 0.99)],
      [c.id, record(50, 0.7)],
      [d.id, record(50)],
    ]);
    expect(luckiestDie([a, b, c, d], records)).toEqual({
      die: c,
      record: record(50, 0.7),
      luck: 0.7,
    });
    expect(luckiestDie([a, b, d], records)?.die).toBe(a);
    expect(luckiestDie([b, d], records)).toBeUndefined();
    expect(luckiestDie([b], records, 1)?.die).toBe(b);
    expect(luckiestDie([named('unknown')], records)).toBeUndefined();
    expect(RANKED_MIN_ROLLS).toBe(10);
  });

  it('break a tie in luck by more rolls, then by the earlier die', () => {
    const records = new Map([
      [a.id, record(20, 0.6)],
      [b.id, record(30, 0.6)],
      [c.id, record(30, 0.6)],
    ]);
    expect(luckiestDie([a, b, c], records)?.die).toBe(b);
    expect(luckiestDie([c, b], records)?.die).toBe(c);
    expect(luckiestDie([b, a], records)?.die).toBe(b);
    // More rolls count only on equal luck.
    records.set(c.id, record(90, 0.5));
    expect(luckiestDie([a, c], records)?.die).toBe(a);
  });

  it('name the set whose dice were tested most', () => {
    const ruby = set('ruby');
    const jade = set('jade');
    const empty = set('empty');
    const records = new Map([
      [a.id, record(5, 0.5, 4)],
      [b.id, record(5, 0.5, 3)],
      [c.id, record(5, 0.5, 6)],
    ]);
    const groups = [
      { set: ruby, dice: [a, b] },
      { set: jade, dice: [c, named('untested')] },
      { set: empty, dice: [] },
    ];
    expect(mostTestedSet(groups, records)).toEqual({ set: ruby, tested: 7 });
    expect(mostTestedSet(groups.slice(1), records)).toEqual({
      set: jade,
      tested: 6,
    });
    // A tie goes to the earlier set.
    const tie = [
      { set: jade, dice: [c] },
      { set: ruby, dice: [a, named('x')] },
    ];
    const tied = new Map([...records, [a.id, record(5, 0.5, 6)]]);
    expect(mostTestedSet(tie, tied)?.set).toBe(jade);
    expect(mostTestedSet([{ set: empty, dice: [] }], records)).toBeUndefined();
    expect(
      mostTestedSet([{ set: ruby, dice: [d] }], new Map([[d.id, record(9)]])),
    ).toBeUndefined();
  });
});

describe('named dice for the engine', () => {
  it('turn a record into a die with its id, name and faces', () => {
    expect(
      namedDie(named('Red', { faces: [1, 1, 2], colour: '#0f0' })),
    ).toEqual({ id: 'named:Red', name: 'Red', faces: [1, 1, 2] });
  });

  it('are found by name, whatever its case, jailed or not', () => {
    const lookup = lookupFor([
      named('Red d20'),
      named('Lucky', { jailed: true, faces: [6, 6] }),
    ]);
    expect(lookup.find('red D20')).toEqual({
      die: { id: 'named:Red d20', name: 'Red d20', faces: [1, 2, 3, 4, 5, 6] },
      jailed: false,
    });
    expect(lookup.find('LUCKY')).toEqual({
      die: { id: 'named:Lucky', name: 'Lucky', faces: [6, 6] },
      jailed: true,
    });
    expect(lookup.find('Blue')).toBeUndefined();
    expect(lookupFor([]).find('Red d20')).toBeUndefined();
  });
});

describe('dieWithFaces', () => {
  const faces = [-1, 0, 1, 6, 7, 8];
  const swing = named('Swing', { faces });

  it('finds the die with the same faces in the same order', () => {
    expect(dieWithFaces([named('d6'), swing], faces)).toBe(swing);
  });

  it('finds none with other faces', () => {
    for (const other of [
      [-1, 0, 1, 6, 7],
      [-1, 0, 1, 6, 7, 8, 9],
      [-1, 0, 1, 6, 8, 7],
      ['-1', 0, 1, 6, 7, 8],
    ])
      expect(dieWithFaces([swing], other)).toBeUndefined();
  });

  it('passes over a jailed and a loaded one', () => {
    const jailed = named('Jailed', { faces, jailed: true });
    const loaded = named('Loaded', { faces, weights: [1, 1, 1, 1, 1, 2] });
    expect(dieWithFaces([jailed, loaded], faces)).toBeUndefined();
    expect(dieWithFaces([jailed, loaded, swing], faces)).toBe(swing);
  });
});

import { describe, expect, it } from 'vitest';

import { customDie, standardDie, type Die } from '@/engine/dice';
import { upgradeExport } from '@/storage/migrations';
import {
  DEFAULT_SETTINGS,
  type ExportData,
  type RollRecord,
  type SessionRecord,
} from '@/storage/schema';

import {
  benchSessionOf,
  dieExport,
  entriesCsv,
  entryCounts,
  labEntries,
  parseCsv,
  parseEntries,
} from './fairness';
import { rollRecord } from './rolls';

const red: Die = { id: 'named:red', name: 'Red d6', faces: [1, 2, 3, 4, 5, 6] };
const d6 = standardDie(6);

const session = (
  id: string,
  kind: SessionRecord['kind'],
  benchDieId?: string,
): SessionRecord => ({
  id,
  name: `Session ${id}`,
  createdAt: 0,
  kind,
  passAndPlay: false,
  ...(benchDieId ? { benchDieId } : {}),
});

function roll(
  id: string,
  sessionId: string,
  time: number,
  dice: readonly [Die, number][],
  source: RollRecord['source'] = 'manual',
  playerId?: string,
): RollRecord {
  return rollRecord({
    id,
    sessionId,
    time,
    pool: { entries: dice.map(([die]) => ({ die, count: 1 })) },
    results: dice.map(([die, faceIndex]) => ({
      die,
      faceIndex,
      face: die.faces[faceIndex],
    })),
    source,
    hidden: false,
    ...(playerId ? { playerId } : {}),
  });
}

const sessions = [
  session('play', 'play'),
  session('bench-red', 'bench', red.id),
  session('bench-d6', 'bench', 'd6'),
];
const rolls = [
  roll('r1', 'bench-red', 3, [[red, 0]]),
  roll('r2', 'play', 1, [
    [red, 5],
    [d6, 2],
  ]),
  roll('r3', 'play', 2, [[red, 1]], 'digital'),
  roll('r4', 'bench-d6', 4, [[d6, 3]]),
  roll('r5', 'play', 5, [[d6, 4]]),
];

describe('lab entries', () => {
  it('finds a die’s bench session', () => {
    expect(benchSessionOf(red.id, sessions)?.id).toBe('bench-red');
    expect(benchSessionOf('d20', sessions)).toBeUndefined();
  });

  it('take every manual result of a named die, oldest first', () => {
    expect(labEntries(red, rolls, sessions)).toEqual([
      { rollId: 'r2', sessionId: 'play', time: 1, faceIndex: 5, bench: false },
      {
        rollId: 'r1',
        sessionId: 'bench-red',
        time: 3,
        faceIndex: 0,
        bench: true,
      },
    ]);
  });

  it('take a smart die’s rolls of a named die like ones entered by hand', () => {
    const smart = {
      ...roll('r6', 'play', 6, [[red, 2]]),
      via: 'bluetooth',
    } as const;
    expect(
      labEntries(red, [...rolls, smart], sessions).map((e) => e.rollId),
    ).toEqual(['r2', 'r1', 'r6']);
  });

  it('take camera-read rolls like ones entered by hand', () => {
    const read = {
      ...roll('r6', 'play', 6, [[red, 2]]),
      via: 'camera',
    } as const;
    expect(
      labEntries(red, [...rolls, read], sessions).map((e) => e.rollId),
    ).toEqual(['r2', 'r1', 'r6']);
  });

  it('take only the bench run of a standard die', () => {
    expect(labEntries(d6, rolls, sessions).map((e) => e.rollId)).toEqual([
      'r4',
    ]);
    expect(labEntries(standardDie(20), rolls, sessions)).toEqual([]);
  });

  it('count faces', () => {
    expect(entryCounts([{ faceIndex: 1 }, { faceIndex: 1 }], 3)).toEqual([
      0, 2, 0,
    ]);
  });
});

describe('per-die export', () => {
  const data: ExportData = {
    app: 'DiceBuddy',
    schemaVersion: 1,
    exportedAt: 9,
    settings: DEFAULT_SETTINGS,
    pools: [{ id: 'p', name: 'p', notation: '2d6', createdAt: 0 }],
    sessions,
    rolls: [...rolls, roll('r6', 'play', 6, [[red, 2]], 'manual', 'ann')],
    dice: [
      {
        id: red.id,
        name: 'Red d6',
        faces: red.faces,
        colour: '#c0392b',
        createdAt: 0,
        jailed: false,
        setId: 'set:ruby',
      },
      {
        id: 'named:blue',
        name: 'Blue',
        colour: '#2563eb',
        faces: [1, 2],
        createdAt: 0,
        jailed: false,
      },
    ],
    players: [
      { id: 'ann', sessionId: 'play', name: 'Ann', colour: '#000', order: 1 },
      { id: 'bob', sessionId: 'x', name: 'Bob', colour: '#000', order: 1 },
    ],
    skins: [],
    sets: [
      { id: 'set:ruby', name: 'Ruby', colour: '#c0392b', createdAt: 0 },
      { id: 'set:jade', name: 'Jade', colour: '#16a34a', createdAt: 0 },
    ],
  };

  const photo = (id: string) => ({
    id,
    type: 'image/jpeg',
    width: 2,
    height: 2,
    data: 'AA==',
  });

  it('holds the die, its results, their sessions and players – and imports as it is', () => {
    const exported = dieExport(data, red);
    expect(exported.dice.map((d) => d.id)).toEqual([red.id]);
    expect(exported.rolls.map((r) => r.id).sort()).toEqual(['r1', 'r2', 'r6']);
    expect(exported.sessions.map((s) => s.id).sort()).toEqual([
      'bench-red',
      'play',
    ]);
    expect(exported.players.map((p) => p.id)).toEqual(['ann']);
    expect(exported.pools).toEqual([]);
    expect(exported.sets.map((s) => s.id)).toEqual(['set:ruby']);
    expect(exported).not.toHaveProperty('photos');
    const reread = upgradeExport(JSON.parse(JSON.stringify(exported)));
    expect(labEntries(red, reread.rolls, reread.sessions)).toEqual(
      labEntries(red, exported.rolls, exported.sessions),
    );
  });

  it('takes along the photos of the die and its set, when the export has photos', () => {
    const withPhotos = {
      ...data,
      photos: [photo(red.id), photo('set:ruby'), photo('set:jade')],
    };
    expect(dieExport(withPhotos, red).photos?.map((p) => p.id)).toEqual([
      red.id,
      'set:ruby',
    ]);
    expect(dieExport(withPhotos, d6).photos).toEqual([]);
  });

  it('holds no die record for a standard die', () => {
    const exported = dieExport(data, d6);
    expect(exported.dice).toEqual([]);
    expect(exported.sets).toEqual([]);
    expect(exported.rolls.map((r) => r.id)).toEqual(['r4']);
  });
});

describe('entries CSV', () => {
  it('writes one row per result and reads back to the same faces', () => {
    const entries = labEntries(red, rolls, sessions);
    const csv = entriesCsv(red, entries, sessions);
    const lines = csv.trimEnd().split('\r\n');
    expect(lines[0]).toBe(
      'entry,time,die,die_id,face,face_index,session,session_id',
    );
    expect(lines[1]).toBe(
      '1,1970-01-01T00:00:00.001Z,{Red d6},named:red,6,5,Session play,play',
    );
    const parsed = parseEntries(csv, red.faces);
    expect(parsed).toEqual({
      ok: true,
      entries: [
        { faceIndex: 5, time: 1 },
        { faceIndex: 0, time: 3 },
      ],
    });
  });

  it('leaves out the session name of a session that is gone', () => {
    const csv = entriesCsv(red, labEntries(red, rolls, sessions), []);
    expect(csv.split('\r\n')[1].endsWith(',,play')).toBe(true);
  });

  it('parses quoted fields, doubled quotes and both line endings', () => {
    expect(parseCsv('a,"b,c","say ""hi"""\r\n1,2,3\n\n4,5,6')).toEqual([
      ['a', 'b,c', 'say "hi"'],
      ['1', '2', '3'],
      ['4', '5', '6'],
    ]);
    expect(parseCsv('x,\n')).toEqual([['x', '']]);
    expect(parseCsv('')).toEqual([]);
  });

  it('reads a face column by label, with defused negatives', () => {
    const fudge = customDie([-1, 0, 1]);
    expect(parseEntries("face\n'-1\n0\n1\n", fudge.faces)).toEqual({
      ok: true,
      entries: [{ faceIndex: 0 }, { faceIndex: 1 }, { faceIndex: 2 }],
    });
    expect(parseEntries('face,time\n1,yesterday', fudge.faces)).toEqual({
      ok: true,
      entries: [{ faceIndex: 2 }],
    });
  });

  it('reads plain lists of faces', () => {
    expect(parseEntries('6 6, 1;2\n3', d6.faces)).toEqual({
      ok: true,
      entries: [5, 5, 0, 1, 2].map((faceIndex) => ({ faceIndex })),
    });
    expect(parseEntries('★ ☐ ★', ['★', '☐'])).toEqual({
      ok: true,
      entries: [{ faceIndex: 0 }, { faceIndex: 1 }, { faceIndex: 0 }],
    });
  });

  it('refuses faces not on the die, empty input and labels that do not say which face', () => {
    expect(parseEntries('', d6.faces)).toEqual({ ok: false, reason: 'empty' });
    expect(parseEntries('face\n', d6.faces)).toEqual({
      ok: false,
      reason: 'empty',
    });
    expect(parseEntries('1 7', d6.faces)).toEqual({
      ok: false,
      reason: 'unknownFace',
      value: '7',
    });
    expect(parseEntries('face\n9', d6.faces)).toEqual({
      ok: false,
      reason: 'unknownFace',
      value: '9',
    });
    expect(parseEntries('face_index\n6', d6.faces)).toEqual({
      ok: false,
      reason: 'unknownFace',
      value: '6',
    });
    expect(parseEntries('face_index\n1.5', d6.faces)).toMatchObject({
      reason: 'unknownFace',
    });
    expect(parseEntries('face_index,face\n,3', d6.faces)).toMatchObject({
      reason: 'unknownFace',
      value: '',
    });
    expect(parseEntries('face_index\n-1', d6.faces)).toMatchObject({
      reason: 'unknownFace',
    });
    expect(parseEntries('face,x\n', d6.faces)).toMatchObject({
      reason: 'empty',
    });
    const averaging = [2, 3, 3, 4, 4, 5];
    expect(parseEntries('3', averaging)).toEqual({
      ok: false,
      reason: 'ambiguous',
      value: '3',
    });
    expect(parseEntries('face\n4', averaging)).toEqual({
      ok: false,
      reason: 'ambiguous',
      value: '4',
    });
    expect(parseEntries('2 5', averaging)).toEqual({
      ok: true,
      entries: [{ faceIndex: 0 }, { faceIndex: 5 }],
    });
    expect(parseEntries('face_index\n2', averaging)).toEqual({
      ok: true,
      entries: [{ faceIndex: 2 }],
    });
    expect(parseEntries('face_index\n2\n', averaging)).toMatchObject({
      ok: true,
    });
    expect(parseEntries('face\n', averaging)).toMatchObject({ ok: false });
    expect(parseEntries('face\n7', averaging)).toMatchObject({
      reason: 'unknownFace',
    });
    expect(parseEntries('face,face_index\n', averaging)).toMatchObject({
      reason: 'empty',
    });
    expect(
      parseEntries('a,face\n1', averaging) as { ok: false; value: string },
    ).toMatchObject({ ok: false, reason: 'unknownFace' });
    expect(parseEntries('a,face\n1,2', averaging)).toMatchObject({
      ok: true,
    });
  });

  it('treats a short row as missing its face', () => {
    expect(parseEntries('x,face\n2', d6.faces)).toMatchObject({
      reason: 'unknownFace',
      value: '',
    });
    expect(parseEntries('x,face_index\n2', d6.faces)).toMatchObject({
      reason: 'unknownFace',
      value: '',
    });
  });
});

describe('lab entries and CSV, in detail', () => {
  const blue: Die = {
    id: 'named:blue',
    name: 'Blue d6',
    faces: [1, 2, 3, 4, 5, 6],
  };

  it('marks as bench entries only single results in the die’s own bench session', () => {
    const more = [
      roll('t1', 'play', 1, [[red, 2]]),
      roll('t2', 'bench-red', 2, [
        [red, 3],
        [d6, 1],
      ]),
      roll('t3', 'bench-red', 3, [[red, 4]]),
    ];
    expect(
      labEntries(red, more, sessions).map((entry) => [
        entry.rollId,
        entry.bench,
      ]),
    ).toEqual([
      ['t1', false],
      ['t2', false],
      ['t3', true],
    ]);
  });

  it('takes a named die without a bench session from the table alone', () => {
    expect(
      labEntries(blue, [roll('b1', 'play', 1, [[blue, 0]])], sessions),
    ).toEqual([
      { rollId: 'b1', sessionId: 'play', time: 1, faceIndex: 0, bench: false },
    ]);
  });

  it('takes only a bench session as a die’s bench', () => {
    expect(
      benchSessionOf(red.id, [session('odd', 'play', red.id), ...sessions])?.id,
    ).toBe('bench-red');
  });

  it('ends the CSV with a line end', () => {
    expect(entriesCsv(red, [], sessions)).toBe(
      'entry,time,die,die_id,face,face_index,session,session_id\r\n',
    );
  });

  it('keeps a last row that ends in an empty field, and drops blank rows', () => {
    expect(parseCsv('a,')).toEqual([['a', '']]);
    expect(parseCsv('a\n  \nb')).toEqual([['a'], ['b']]);
  });

  it('undoes only a leading defusing quote', () => {
    expect(parseEntries("a'-b", ["a'-b", 'c'])).toEqual({
      ok: true,
      entries: [{ faceIndex: 0 }],
    });
  });

  it('trims header cells, face labels and face indices', () => {
    expect(
      parseEntries('time, face_index\n2024-01-02T00:00:00Z, 2', red.faces),
    ).toEqual({
      ok: true,
      entries: [{ faceIndex: 2, time: Date.parse('2024-01-02T00:00:00Z') }],
    });
    expect(parseEntries('face\n 3 ', red.faces)).toEqual({
      ok: true,
      entries: [{ faceIndex: 2 }],
    });
    expect(parseEntries('face_index,time\n ,2024-01-02', red.faces)).toEqual({
      ok: false,
      reason: 'unknownFace',
      value: '',
    });
  });
});

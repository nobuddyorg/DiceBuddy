import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { customDie, standardDie, type Die, type Pool } from '@/engine/dice';
import {
  numericSumDistribution,
  probabilityAtLeast,
} from '@/engine/distribution';
import { runProbability } from '@/engine/runs';
import type {
  NamedDieRecord,
  PlayerRecord,
  RollRecord,
  SessionRecord,
} from '@/storage/schema';

import { rollRecord } from './rolls';
import {
  milestones,
  moments,
  momentTier,
  rollMoment,
  MAX_SESSION_SPAN,
  type CabinetData,
  type Moment,
} from './trophies';

const play = (id: string): SessionRecord => ({
  id,
  name: id,
  createdAt: 0,
  kind: 'play',
  passAndPlay: false,
});

let counter = 0;
/** A roll of `dice` showing `faces` (values, matched to face indices), in session `sessionId` at `time`. */
function roll(
  dice: readonly Die[],
  faces: readonly (number | string)[],
  options: {
    sessionId?: string;
    time?: number;
    playerId?: string;
    hidden?: boolean;
    source?: RollRecord['source'];
  } = {},
): RollRecord {
  const entries: { die: Die; count: number }[] = [];
  for (const die of dice) {
    const last = entries.at(-1);
    if (last?.die.id === die.id) last.count++;
    else entries.push({ die, count: 1 });
  }
  return rollRecord({
    id: `r${counter++}`,
    sessionId: options.sessionId ?? 's',
    time: options.time ?? counter,
    pool: { entries },
    results: dice.map((die, index) => ({
      die,
      faceIndex: die.faces.indexOf(faces[index]),
      face: faces[index],
    })),
    source: options.source ?? 'digital',
    hidden: options.hidden ?? false,
    playerId: options.playerId,
  });
}

const d6 = standardDie(6);
const d10 = standardDie(10);
const d20 = standardDie(20);
const d100 = standardDie(100);
/** A number within 10⁻ᵈⁱᵍⁱᵗˢ, typed so toEqual's expectation stays typed. */
const near = (value: number, digits: number): unknown =>
  expect.closeTo(value, digits);
const many = <T>(count: number, value: T): T[] =>
  new Array<T>(count).fill(value);

const players: PlayerRecord[] = [
  { id: 'p1', sessionId: 's', name: ' Al ', colour: '#000', order: 1 },
  { id: 'p2', sessionId: 's', name: 'Bo', colour: '#111', order: 2 },
];

const data = (
  rolls: readonly RollRecord[],
  extra: Partial<CabinetData> = {},
): CabinetData => ({
  rolls,
  sessions: [play('s'), play('t')],
  players,
  dice: [],
  ...extra,
});

const ofKind = <K extends Moment['kind']>(list: readonly Moment[], kind: K) =>
  list.filter(
    (moment): moment is Extract<Moment, { kind: K }> => moment.kind === kind,
  );

describe('a single roll as a moment', () => {
  it('calls all maximums on three or more dice by its name, with the exact chance', () => {
    const record = roll(many(3, d6), [6, 6, 6], { time: 5 });
    expect(rollMoment(record)).toEqual({
      id: `roll-${record.id}`,
      kind: 'allMax',
      probability: near(1 / 216, 15),
      time: 5,
      sessionId: 's',
      pools: ['3d6'],
      rollId: record.id,
      total: 18,
      direction: 'high',
      dice: 3,
    });
    const low = rollMoment(roll(many(3, d6), [1, 1, 1]));
    expect(low?.kind).toBe('allMin');
    expect(low?.direction).toBe('low');
    expect(low?.probability).toBeCloseTo(1 / 216, 15);
  });

  it('keeps two dice at their maximum a rare total like any other', () => {
    const moment = rollMoment(roll([d100, d100], [100, 100]));
    expect(moment?.kind).toBe('rareTotal');
    expect(moment?.probability).toBeCloseTo(1e-4, 15);
    expect(moment?.dice).toBe(2);
    expect(rollMoment(roll([d100, d100], [1, 1]))?.kind).toBe('rareTotal');
  });

  it('never makes a moment of a roll the game master steered', () => {
    for (const cheat of ['fudge', 'forced', 'loaded', 'limited'] as const)
      expect(
        rollMoment({ ...roll([d100, d100], [100, 100]), cheat }),
      ).toBeUndefined();
  });

  it('takes the rarer tail of a total that is not the extreme', () => {
    // 4d6: 23 or more comes up in 5 of 1,296 rolls.
    const moment = rollMoment(roll(many(4, d6), [6, 6, 6, 5]));
    expect(moment?.kind).toBe('rareTotal');
    expect(moment?.direction).toBe('high');
    expect(moment?.probability).toBeCloseTo(5 / 1296, 15);
    expect(moment?.total).toBe(23);
    const low = rollMoment(roll(many(4, d6), [1, 1, 1, 2]));
    expect(low?.kind).toBe('rareTotal');
    expect(low?.direction).toBe('low');
  });

  it('starts at 1 in 100, rounding forgiven', () => {
    // 0.1 × 0.1 is 0.010000000000000002 in floating point.
    const tens = rollMoment(roll([d10, d10], [10, 10]));
    expect(tens?.kind).toBe('rareTotal');
    expect(tens?.probability).toBeCloseTo(0.01, 15);
    expect(rollMoment(roll([d100], [1]))?.direction).toBe('low');
    // 1 in 36 is no moment, nor is 17 on 3d6 (1 in 54).
    expect(rollMoment(roll([d6, d6], [6, 6]))).toBeUndefined();
    expect(rollMoment(roll(many(3, d6), [6, 6, 5]))).toBeUndefined();
  });

  it('leaves hidden rolls and rolls without a total out', () => {
    expect(
      rollMoment(roll(many(3, d6), [6, 6, 6], { hidden: true })),
    ).toBeUndefined();
    const star = customDie(['★', '☐']);
    expect(rollMoment(roll(many(8, star), many(8, '★')))).toBeUndefined();
    const withoutTotal: RollRecord = { ...roll(many(3, d6), [6, 6, 6]) };
    delete (withoutTotal as { total?: number }).total;
    expect(rollMoment(withoutTotal)).toBeUndefined();
  });
});

describe('the moments of the stored rolls', () => {
  it('names the player, counts only play sessions and puts the rarest first', () => {
    const bench: SessionRecord = {
      ...play('b'),
      kind: 'bench',
      benchDieId: 'd100',
    };
    const rolls = [
      roll(many(3, d6), [6, 6, 6], { time: 10, playerId: 'p1' }),
      roll([d100], [100], { time: 5 }),
      roll([d100], [1], { time: 7, playerId: 'nobody' }),
      roll([d100, d100], [100, 100], { sessionId: 'b', time: 1 }),
      roll([d100, d100], [1, 1], { sessionId: 'unknown', time: 2 }),
    ];
    const list = moments(data(rolls, { sessions: [play('s'), bench] }));
    expect(list.map((m) => m.id)).toEqual([
      `roll-${rolls[0].id}`,
      `roll-${rolls[1].id}`,
      `roll-${rolls[2].id}`,
    ]);
    expect(list[0].player).toBe('Al');
    expect('player' in list[1]).toBe(false);
    expect('player' in list[2]).toBe(false);
  });

  it('finds nothing in no rolls', () => {
    expect(moments(data([]))).toEqual([]);
  });

  it('finds a long streak above the average, with the chance of such a run anywhere in the session', () => {
    // 1d20: 11 or more is above the average of 10.5, a chance of ½. Eight in a row among nine rolls.
    const faces = [3, 15, 11, 20, 12, 18, 11, 14, 16];
    const rolls = faces.map((face, index) =>
      roll([d20], [face], { time: 100 + index, playerId: 'p2' }),
    );
    // In any order: the rolls are put in the order they were rolled.
    const [streak] = ofKind(moments(data([...rolls].reverse())), 'streak');
    expect(streak).toEqual({
      id: 'streak-high-s',
      kind: 'streak',
      probability: near(runProbability(many(9, 0.5), 8), 15),
      time: 108,
      sessionId: 's',
      player: 'Bo',
      pools: ['1d20'],
      direction: 'high',
      length: 8,
      rolls: 9,
    });
    // Two places the run of eight could start, overlapping in seven rolls: 3 of the 512 sequences, more than ½⁸.
    expect(streak.probability).toBeCloseTo(3 / 512, 15);
  });

  it('finds a streak below the average, and tells no player when several rolled it', () => {
    const faces = [2, 9, 1, 4, 10, 3, 7];
    const rolls = faces.map((face, index) =>
      roll([d20], [face], {
        sessionId: 't',
        playerId: index % 2 ? 'p1' : 'p2',
      }),
    );
    const list = moments(data(rolls));
    const [streak] = ofKind(list, 'streak');
    expect(streak.id).toBe('streak-low-t');
    expect(streak.direction).toBe('low');
    expect(streak.probability).toBeCloseTo(0.5 ** 7, 15);
    expect('player' in streak).toBe(false);
    expect(ofKind(list, 'session')).toEqual([]);
  });

  it('needs five rolls in a row, however unlikely four were', () => {
    // A die that lands above its average of 1.9 one time in ten.
    const rare = customDie([1, 1, 1, 1, 1, 1, 1, 1, 1, 10]);
    const four = many(4, 10).map((face) => roll([rare], [face]));
    expect(ofKind(moments(data(four)), 'streak')).toEqual([]);
    const five = many(5, 10).map((face) => roll([rare], [face]));
    const [streak] = ofKind(moments(data(five)), 'streak');
    expect(streak.length).toBe(5);
    expect(streak.probability).toBeCloseTo(1e-5, 15);
  });

  it('lists every pool of a mixed streak once', () => {
    const rolls = [
      roll([d20], [20]),
      roll([d100], [90]),
      roll([d20], [19]),
      roll([d100], [80]),
      roll([d20], [18]),
      roll([d20], [17]),
      roll([d20], [16]),
    ];
    const [streak] = ofKind(moments(data(rolls)), 'streak');
    expect(streak.pools).toEqual(['1d20', '1d100']);
  });

  it('counts the average itself as neither above nor below, however it rounds', () => {
    // 6d6 averages 21 (20.999999999999996 in floating point), 10d6 averages 35 (35.00000000000002), 2d6 exactly 7.
    const cases: [number[], number[], number[]][] = [
      [
        [3, 4],
        [4, 4],
        [3, 3],
      ],
      [
        [3, 3, 3, 4, 4, 4],
        [4, 4, 4, 4, 3, 3],
        [3, 3, 3, 3, 4, 4],
      ],
      [
        [...many(5, 3), ...many(5, 4)],
        [...many(6, 4), ...many(4, 3)],
        [...many(6, 3), ...many(4, 4)],
      ],
    ];
    for (const [average, higher, lower] of cases) {
      const dice = many(average.length, d6);
      // Four above, the average, four above: no run of five, and the same for below. Nine in a row would be one.
      for (const side of [higher, lower]) {
        const faces = [...many(4, side), average, ...many(4, side)];
        const rolls = faces.map((rolled, time) => roll(dice, rolled, { time }));
        expect(ofKind(moments(data(rolls)), 'streak')).toEqual([]);
      }
    }
  });

  it('lets a hidden roll or one without a total break a streak, and keeps the hidden one out of the count', () => {
    const above = () => roll([d20], [20]);
    const star = customDie(['★']);
    const breakers = [
      () => roll([d20], [20], { hidden: true }),
      () => roll([star], ['★']),
    ];
    for (const breaker of breakers) {
      // Made in order, so their times are in order too.
      const rolls = [above(), above(), above(), above(), breaker()];
      rolls.push(above(), above());
      expect(ofKind(moments(data(rolls)), 'streak')).toEqual([]);
    }
    const hidden = roll([d20], [20], { hidden: true });
    const [streak] = ofKind(
      moments(data([hidden, ...many(8, 0).map(above)])),
      'streak',
    );
    expect(streak.rolls).toBe(8);
    expect(streak.probability).toBeCloseTo(0.5 ** 8, 15);
  });

  it('finds a session far above its expectation, with the exact chance of its sum or more', () => {
    // Five rolls of 2d6, all double sixes: 60 against an expected 35; only all ten dice on six get there.
    const rolls = many(5, 0).map((_, index) =>
      roll([d6, d6], [6, 6], { time: 50 + index, playerId: 'p1' }),
    );
    const list = moments(data(rolls));
    expect(ofKind(list, 'streak')).toEqual([]);
    expect(ofKind(list, 'session')).toEqual([
      {
        id: 'session-s',
        kind: 'session',
        probability: near(6 ** -10, 20),
        time: 54,
        sessionId: 's',
        player: 'Al',
        pools: ['2d6'],
        sum: 60,
        expected: near(35, 9),
        rolls: 5,
      },
    ]);
  });

  it('works the session sum out exactly over mixed pools and leaves hidden rolls out of it', () => {
    const rolls = [
      roll([d6, d6], [6, 5]),
      roll([d20], [19]),
      roll([d6, d6], [6, 6], { hidden: true }),
      roll([d20], [20]),
      roll([d6, d6], [5, 6]),
      roll([d20], [18]),
    ];
    const [session] = ofKind(moments(data(rolls)), 'session');
    const exact = probabilityAtLeast(
      numericSumDistribution({
        entries: [
          { die: d6, count: 4 },
          { die: d20, count: 3 },
        ],
      }),
      79,
    );
    expect(session.sum).toBe(79);
    expect(session.rolls).toBe(5);
    expect(session.expected).toBeCloseTo(14 + 31.5, 9);
    expect(session.probability).toBeCloseTo(exact, 15);
    expect(session.pools).toEqual(['2d6', '1d20']);
    expect('player' in session).toBe(false);
  });

  it('counts modifiers and dice taken away into the session sum exactly', () => {
    const d4 = standardDie(4);
    const pool = {
      entries: [
        { die: d20, count: 1 },
        { die: d4, count: 1, negative: true as const },
      ],
      modifier: 2,
    };
    // 1d20-1d4+2 five times, each 18 − 1 + 2 = 19.
    const rolls = many(5, 0).map(() =>
      rollRecord({
        id: `r${counter++}`,
        sessionId: 's',
        time: counter,
        pool,
        results: [
          { die: d20, faceIndex: 17, face: 18 },
          { die: d4, faceIndex: 0, face: 1 },
        ],
        source: 'digital',
        hidden: false,
      }),
    );
    const [session] = ofKind(moments(data(rolls)), 'session');
    expect(session.sum).toBe(95);
    expect(session.expected).toBeCloseTo(5 * (10.5 - 2.5 + 2), 9);
    expect(session.probability).toBeCloseTo(
      probabilityAtLeast(
        numericSumDistribution({
          entries: [
            { die: d20, count: 5 },
            { die: d4, count: 5, negative: true },
          ],
          modifier: 10,
        }),
        95,
      ),
      15,
    );
    expect(session.pools).toEqual(['1d20-1d4+2']);
  });

  it('keeps a named die apart from the same die with other faces (edited between rolls)', () => {
    const before: Die = { id: 'named:x', name: 'X', faces: [1, 2] };
    const after: Die = { id: 'named:x', name: 'X', faces: [1, 2, 3, 4, 5, 6] };
    const rolls = [
      ...many(3, 0).map(() => roll([before], [2])),
      ...many(3, 0).map(() => roll([after], [6])),
    ];
    const [session] = ofKind(moments(data(rolls)), 'session');
    // Each die on its highest face: ½³ · (1/6)³.
    expect(session.probability).toBeCloseTo(0.5 ** 3 / 216, 15);
  });

  it('needs five rolls, a sum above expectation and a chance of 1 in 100 for a session', () => {
    const fours = many(4, 0).map(() => roll([d6, d6], [6, 6]));
    expect(ofKind(moments(data(fours)), 'session')).toEqual([]);
    const low = many(5, 0).map(() => roll([d6, d6], [1, 1]));
    expect(ofKind(moments(data(low)), 'session')).toEqual([]);
    // 45 on 10d6 (sixes and fives) or more: about 3 %.
    const good = many(5, 0).map(() => roll([d6, d6], [5, 4]));
    expect(ofKind(moments(data(good)), 'session')).toEqual([]);
  });

  it('leaves out a session whose exact sum would span more than the limit', () => {
    // d101: 100 values apart per roll, so 100 rolls span exactly the limit and 101 go past it.
    const d101 = standardDie(101);
    expect(MAX_SESSION_SPAN).toBe(100 * 100);
    const top = (count: number) =>
      many(count, 0).map(() => roll([d101], [101]));
    expect(ofKind(moments(data(top(100))), 'session')).toHaveLength(1);
    expect(ofKind(moments(data(top(101))), 'session')).toEqual([]);
  });

  it('orders equally rare moments by time', () => {
    const rolls = [20, 30, 10, 40].map((time) =>
      roll(many(3, d6), [6, 6, 6], { time, sessionId: `${time}` }),
    );
    const sessions = rolls.map((r) => play(r.sessionId));
    expect(moments(data(rolls, { sessions })).map((m) => m.time)).toEqual([
      10, 20, 30, 40,
    ]);
  });

  it('orders equally rare moments of different sessions by time too', () => {
    // Session a starts first, but its streak ends after session b's.
    const rolls = [
      roll([d20], [3], { sessionId: 'a', time: 0 }),
      ...many(8, 0).map((_, i) =>
        roll([d20], [20], { sessionId: 'b', time: 10 + i }),
      ),
      ...many(8, 0).map((_, i) =>
        roll([d20], [20], { sessionId: 'a', time: 100 + i }),
      ),
      roll([d20], [3], { sessionId: 'b', time: 200 }),
    ];
    const sessions = [play('a'), play('b')];
    expect(moments(data(rolls, { sessions })).map((m) => m.id)).toEqual([
      'session-a',
      'session-b',
      'streak-high-b',
      'streak-high-a',
    ]);
  });

  it('never calls something a moment that is likelier than 1 in 100, whatever the rolls', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            face: fc.integer({ min: 1, max: 20 }),
            session: fc.constantFrom('s', 't'),
            hidden: fc.boolean(),
          }),
          { maxLength: 40 },
        ),
        (specs) => {
          const rolls = specs.map((spec, index) =>
            roll([d20], [spec.face], {
              sessionId: spec.session,
              hidden: spec.hidden,
              time: index,
            }),
          );
          const list = moments(data(rolls));
          for (const moment of list) {
            expect(moment.probability).toBeLessThanOrEqual(0.01 + 1e-12);
            expect(moment.probability).toBeGreaterThan(0);
          }
          // Sorted, rarest first.
          for (let i = 1; i < list.length; i++)
            expect(list[i].probability).toBeGreaterThanOrEqual(
              list[i - 1].probability,
            );
        },
      ),
    );
  });
});

describe('tiers', () => {
  it('names the order of magnitude a chance reached, rounding forgiven', () => {
    expect(momentTier(0.01)).toBe(100);
    expect(momentTier(1 / 216)).toBe(100);
    expect(momentTier(0.001)).toBe(1000);
    expect(momentTier(0.1 ** 3)).toBe(1000);
    expect(momentTier(1 / 1296)).toBe(1000);
    expect(momentTier(6 ** -10)).toBe(10_000_000);
  });
});

describe('milestones', () => {
  const pool: Pool = { entries: [{ die: d6, count: 1 }] };
  const plain = (count: number, sessionId = 's', start = 0) =>
    many(count, 0).map((_, index) =>
      rollRecord({
        id: `${sessionId}-${start + index}`,
        sessionId,
        time: start + index,
        pool,
        results: [{ die: d6, faceIndex: 0, face: 1 }],
        source: 'digital',
        hidden: index % 2 === 0,
      }),
    );

  it('marks the 100th and 1,000th roll of play sessions, hidden ones included, bench ones not', () => {
    const bench: SessionRecord = { ...play('b'), kind: 'bench' };
    const rolls = [...plain(99), ...plain(5, 'b', 1000)].reverse();
    expect(milestones(data(rolls, { sessions: [play('s'), bench] }))).toEqual(
      [],
    );
    const enough = [...plain(1000)].reverse();
    expect(milestones(data(enough))).toEqual([
      { kind: 'rolls', id: 'rolls-100', count: 100, time: 99 },
      { kind: 'rolls', id: 'rolls-1000', count: 1000, time: 999 },
    ]);
  });

  it('marks the 10th session from its first roll, counting only sessions with rolls', () => {
    const sessions = [
      ...many(11, 0).map((_, index) => play(`s${index}`)),
      play('empty'),
    ];
    // Session s0 starts last, so the tenth session starts with its first roll at 500.
    const rolls = sessions
      .slice(0, 10)
      .flatMap((session, index) =>
        plain(2, session.id, index === 0 ? 500 : index * 10),
      );
    expect(milestones(data(rolls, { sessions }))).toEqual([
      { kind: 'sessions', id: 'sessions-10', count: 10, time: 500 },
    ]);
    const nine = rolls.filter((r) => r.sessionId !== 's0');
    expect(milestones(data(nine, { sessions }))).toEqual([]);
  });

  /** Manual results of a die, cycling through its faces: a die that looks fair after enough of them. */
  const results = (
    die: Die,
    count: number,
    sessionId: string,
    pick = (index: number) => index % die.faces.length,
  ) =>
    many(count, 0).map((_, index) =>
      rollRecord({
        id: `${die.id}-${sessionId}-${index}`,
        sessionId,
        time: 10_000 + index,
        pool: { entries: [{ die, count: 1 }] },
        results: [
          { die, faceIndex: pick(index), face: die.faces[pick(index)] },
        ],
        source: 'manual',
        hidden: false,
      }),
    );

  it('marks a named die and a standard die that look fair on the test bench', () => {
    const red: NamedDieRecord = {
      id: 'named:red',
      name: 'Red',
      colour: '#f00',
      faces: [1, 2, 3, 4, 5, 6],
      createdAt: 0,
      jailed: false,
    };
    const sessions: SessionRecord[] = [
      play('s'),
      { ...play('bench-d6'), kind: 'bench', benchDieId: 'd6' },
      { ...play('bench-red'), kind: 'bench', benchDieId: 'named:red' },
    ];
    const redDie: Die = { id: red.id, name: red.name, faces: red.faces };
    const rolls = [
      ...results(redDie, 900, 'bench-red'),
      ...results(d6, 600, 'bench-d6'),
    ];
    expect(milestones(data(rolls, { sessions, dice: [red] }))).toEqual([
      {
        kind: 'fairDie',
        id: 'fair-d6',
        die: 'd6',
        results: 600,
        time: 10_599,
      },
      {
        kind: 'fairDie',
        id: 'fair-named:red',
        die: 'Red',
        results: 900,
        time: 10_899,
      },
    ]);
  });

  it('marks a two-faced die too', () => {
    const coin: NamedDieRecord = {
      id: 'named:coin',
      name: 'Coin',
      colour: '#000',
      faces: [1, 2],
      createdAt: 0,
      jailed: false,
    };
    const rolls = results(
      { id: coin.id, name: coin.name, faces: coin.faces },
      400,
      's',
    );
    expect(milestones(data(rolls, { dice: [coin] }))).toEqual([
      expect.objectContaining({ kind: 'rolls', count: 100 }) as unknown,
      expect.objectContaining({
        kind: 'fairDie',
        die: 'Coin',
        results: 400,
      }) as unknown,
    ]);
  });

  it('marks no die that is still being tested or looks biased', () => {
    const sessions: SessionRecord[] = [
      { ...play('bench-d6'), kind: 'bench', benchDieId: 'd6' },
      { ...play('bench-d4'), kind: 'bench', benchDieId: 'd4' },
    ];
    const rolls = [
      ...results(d6, 600, 'bench-d6', () => 5),
      ...results(standardDie(4), 12, 'bench-d4'),
    ];
    expect(milestones(data(rolls, { sessions }))).toEqual([]);
  });

  it('skips a one-faced die and the results of faces a die no longer has', () => {
    const one: NamedDieRecord = {
      id: 'named:one',
      name: 'One',
      colour: '#000',
      faces: [1],
      createdAt: 0,
      jailed: false,
    };
    const shrunk: NamedDieRecord = {
      id: 'named:shrunk',
      name: 'Shrunk',
      colour: '#000',
      faces: [1, 2, 3, 4, 5, 6],
      createdAt: 0,
      jailed: false,
    };
    const asNamed = (record: NamedDieRecord): Die => ({
      id: record.id,
      name: record.name,
      faces: record.faces,
    });
    // The die had eight faces once: its results on 7 and 8 are no results of the die it is now.
    const wide: Die = { ...asNamed(shrunk), faces: [1, 2, 3, 4, 5, 6, 7, 8] };
    const sessions: SessionRecord[] = [
      play('t'),
      { ...play('bench'), kind: 'bench', benchDieId: 'named:shrunk' },
    ];
    const rolls = [
      ...results(asNamed(one), 50, 't'),
      ...results(wide, 800, 'bench'),
    ];
    const found = milestones(data(rolls, { sessions, dice: [one, shrunk] }));
    expect(found.filter((m) => m.kind === 'fairDie')).toEqual([
      {
        kind: 'fairDie',
        id: 'fair-named:shrunk',
        die: 'Shrunk',
        results: 600,
        time: 10_797,
      },
    ]);
  });
});

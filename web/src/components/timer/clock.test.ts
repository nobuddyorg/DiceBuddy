import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  ALERT_FRESH_MS,
  alertDue,
  canUndo,
  formatDuration,
  formatTurn,
  LIMITS,
  MAX_CLOCK_PLAYERS,
  nextRound,
  parseClock,
  parseRoster,
  pass,
  pause,
  playerTime,
  resume,
  running,
  serializeClock,
  startClock,
  turnStatus,
  turnTime,
  undo,
  UNDO_DEPTH,
  warningAt,
  WARNING_SHARE,
  type ClockState,
} from './clock';

const ANA = { name: 'Ana', colour: '#0072b2' };
const BEN = { name: 'Ben', colour: '#c75b00' };
const CAT = { name: 'Cat', colour: '#00805d' };
const T0 = 1_700_000_000_000;

function game(
  options: { limit?: number; signal?: boolean } = {},
  players = [ANA, BEN, CAT],
): ClockState {
  return startClock(
    players,
    { limit: options.limit ?? 0, signal: options.signal ?? true },
    T0,
  );
}

describe('starting a game', () => {
  it("is the first player's turn in round 1, running from now", () => {
    const state = game({ limit: 60_000, signal: false });
    expect(state).toEqual({
      players: [ANA, BEN, CAT],
      limit: 60_000,
      signal: false,
      current: 0,
      round: 1,
      used: [0, 0, 0],
      turnUsed: 0,
      turn: 0,
      since: T0,
      history: [],
    });
    expect(running(state)).toBe(true);
    expect(canUndo(state)).toBe(false);
  });

  it('copies only the name and colour of each player', () => {
    const state = startClock(
      [{ ...ANA, id: 'p1', order: 3 } as typeof ANA],
      { limit: 0, signal: true },
      T0,
    );
    expect(state.players).toEqual([ANA]);
  });

  it('reads a negative limit as none', () => {
    expect(game({ limit: -5 }).limit).toBe(0);
  });

  it(`takes 1 to ${MAX_CLOCK_PLAYERS} players`, () => {
    expect(() => game({}, [])).toThrow(
      new RangeError(`1 to ${MAX_CLOCK_PLAYERS} players`),
    );
    expect(game({}, [ANA]).players).toHaveLength(1);
    const many = Array.from({ length: MAX_CLOCK_PLAYERS }, () => ANA);
    expect(game({}, many).players).toHaveLength(MAX_CLOCK_PLAYERS);
    expect(() => game({}, [...many, ANA])).toThrow(RangeError);
  });

  it('offers no limit and a few common ones', () => {
    expect(LIMITS[0]).toBe(0);
    expect(LIMITS.every((limit, i) => i === 0 || limit > LIMITS[i - 1])).toBe(
      true,
    );
  });
});

describe('reading the clock', () => {
  it('counts the running turn from the time it began, not from ticks', () => {
    const state = game();
    expect(turnTime(state, T0 + 12_345)).toBe(12_345);
    expect(playerTime(state, 0, T0 + 12_345)).toBe(12_345);
    expect(playerTime(state, 1, T0 + 12_345)).toBe(0);
  });

  it('never runs backwards when the system clock is set back', () => {
    const state = game();
    expect(turnTime(state, T0 - 10_000)).toBe(0);
    expect(playerTime(state, 0, T0 - 10_000)).toBe(0);
  });

  it('stands still while paused', () => {
    const paused = pause(game(), T0 + 4_000);
    expect(running(paused)).toBe(false);
    expect(paused.since).toBeUndefined();
    expect(turnTime(paused, T0 + 99_000)).toBe(4_000);
    expect(playerTime(paused, 0, T0 + 99_000)).toBe(4_000);
  });

  it('runs on from where it stood after a resume', () => {
    const resumed = resume(pause(game(), T0 + 4_000), T0 + 60_000);
    expect(resumed.since).toBe(T0 + 60_000);
    expect(turnTime(resumed, T0 + 61_000)).toBe(5_000);
  });

  it('ignores a pause while paused and a resume while running', () => {
    const state = game();
    expect(resume(state, T0 + 5)).toBe(state);
    const paused = pause(state, T0 + 5);
    expect(pause(paused, T0 + 50)).toBe(paused);
  });
});

describe('passing the turn', () => {
  it('books the turn to its player and starts the next one', () => {
    const state = pass(game(), T0 + 10_000);
    expect(state.current).toBe(1);
    expect(state.used).toEqual([10_000, 0, 0]);
    expect(state.turnUsed).toBe(0);
    expect(state.turn).toBe(1);
    expect(state.since).toBe(T0 + 10_000);
    expect(canUndo(state)).toBe(true);
    expect(turnTime(state, T0 + 13_000)).toBe(3_000);
    expect(playerTime(state, 1, T0 + 13_000)).toBe(3_000);
    expect(playerTime(state, 0, T0 + 13_000)).toBe(10_000);
  });

  it('starts a new round after the last player', () => {
    let state = game();
    state = pass(state, T0 + 1_000);
    state = pass(state, T0 + 2_000);
    expect(state.round).toBe(1);
    state = pass(state, T0 + 3_000);
    expect(state.current).toBe(0);
    expect(state.round).toBe(2);
    expect(state.used).toEqual([1_000, 1_000, 1_000]);
  });

  it('leaves a paused clock paused', () => {
    const state = pass(pause(game(), T0 + 2_000), T0 + 50_000);
    expect(running(state)).toBe(false);
    expect(state.used).toEqual([2_000, 0, 0]);
    expect(turnTime(state, T0 + 90_000)).toBe(0);
  });

  it('goes round a single player, a round per turn', () => {
    const state = pass(game({}, [ANA]), T0 + 1_000);
    expect(state.current).toBe(0);
    expect(state.round).toBe(2);
  });

  it('adds a round by hand without changing whose turn it is', () => {
    const state = nextRound(pass(game(), T0 + 1_000), T0 + 3_000);
    expect(state.round).toBe(2);
    expect(state.current).toBe(1);
    expect(state.turn).toBe(1);
    expect(turnTime(state, T0 + 3_000)).toBe(2_000);
    expect(state.used).toEqual([1_000, 2_000, 0]);
  });
});

describe('undo', () => {
  it('gives a mistaken pass back, with the time since booked to the player whose turn it was', () => {
    const passed = pass(game(), T0 + 10_000);
    const undone = undo(passed, T0 + 13_000);
    expect(undone.current).toBe(0);
    expect(undone.round).toBe(1);
    expect(undone.turn).toBe(0);
    expect(undone.used).toEqual([13_000, 0, 0]);
    expect(undone.turnUsed).toBe(13_000);
    expect(undone.since).toBe(T0 + 13_000);
    expect(turnTime(undone, T0 + 14_000)).toBe(14_000);
    expect(canUndo(undone)).toBe(false);
  });

  it('takes a round back too', () => {
    let state = game();
    for (let i = 1; i <= 3; i++) state = pass(state, T0 + i * 1_000);
    expect(state.round).toBe(2);
    const undone = undo(state, T0 + 4_000);
    expect(undone.round).toBe(1);
    expect(undone.current).toBe(2);
    expect(undone.used).toEqual([1_000, 1_000, 2_000]);
  });

  it('takes back a round added by hand, keeping the time', () => {
    const added = nextRound(game(), T0 + 1_000);
    const undone = undo(added, T0 + 5_000);
    expect(undone.round).toBe(1);
    expect(undone.used).toEqual([5_000, 0, 0]);
    expect(undone.turnUsed).toBe(5_000);
  });

  it('goes back one step at a time', () => {
    let state = game();
    state = pass(state, T0 + 1_000);
    state = pass(state, T0 + 2_000);
    state = undo(state, T0 + 2_500);
    expect(state.current).toBe(1);
    expect(state.used).toEqual([1_000, 1_500, 0]);
    state = undo(state, T0 + 3_000);
    expect(state.current).toBe(0);
    expect(state.used).toEqual([3_000, 0, 0]);
    expect(undo(state, T0 + 4_000)).toBe(state);
  });

  it('keeps a paused clock paused', () => {
    const state = pause(pass(game(), T0 + 1_000), T0 + 3_000);
    const undone = undo(state, T0 + 50_000);
    expect(running(undone)).toBe(false);
    expect(undone.used).toEqual([3_000, 0, 0]);
  });

  it(`remembers the last ${UNDO_DEPTH} changes`, () => {
    let state = game();
    for (let i = 1; i <= UNDO_DEPTH + 5; i++) state = pass(state, T0 + i);
    expect(state.history).toHaveLength(UNDO_DEPTH);
    expect(state.history[0].turn).toBe(5);
    expect(state.history.at(-1)?.turn).toBe(UNDO_DEPTH + 4);
  });

  it('never loses or makes up time: the players together have used all the running time', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            action: fc.constantFrom('pass', 'round', 'undo', 'pause', 'resume'),
            wait: fc.integer({ min: 0, max: 100_000 }),
          }),
          { maxLength: 40 },
        ),
        (steps) => {
          let state = game();
          let now = T0;
          let ran = 0;
          for (const { action, wait } of steps) {
            if (running(state)) ran += wait;
            now += wait;
            if (action === 'pass') state = pass(state, now);
            if (action === 'round') state = nextRound(state, now);
            if (action === 'undo') state = undo(state, now);
            if (action === 'pause') state = pause(state, now);
            if (action === 'resume') state = resume(state, now);
          }
          const total = state.players.reduce(
            (sum, _, player) => sum + playerTime(state, player, now),
            0,
          );
          expect(total).toBe(ran);
          expect(turnTime(state, now)).toBeLessThanOrEqual(
            playerTime(state, state.current, now),
          );
        },
      ),
    );
  });
});

describe('the per-turn limit', () => {
  it('warns when a fifth of the limit is left', () => {
    expect(WARNING_SHARE).toBe(0.2);
    expect(warningAt(60_000)).toBe(48_000);
    expect(warningAt(30_000)).toBe(24_000);
  });

  it('is ok, then a warning, then over', () => {
    const state = game({ limit: 60_000 });
    expect(turnStatus(state, T0 + 47_999)).toEqual({
      elapsed: 47_999,
      remaining: 12_001,
      phase: 'ok',
    });
    expect(turnStatus(state, T0 + 48_000).phase).toBe('warning');
    expect(turnStatus(state, T0 + 59_999).phase).toBe('warning');
    expect(turnStatus(state, T0 + 60_000)).toEqual({
      elapsed: 60_000,
      remaining: 0,
      phase: 'over',
    });
    expect(turnStatus(state, T0 + 75_000).remaining).toBe(-15_000);
  });

  it('has no remaining time and no warning without a limit', () => {
    expect(turnStatus(game(), T0 + 10 ** 9)).toEqual({
      elapsed: 10 ** 9,
      phase: 'ok',
    });
  });

  it('starts every turn afresh', () => {
    const state = pass(game({ limit: 60_000 }), T0 + 59_000);
    expect(turnStatus(state, T0 + 60_000)).toEqual({
      elapsed: 1_000,
      remaining: 59_000,
      phase: 'ok',
    });
  });
});

describe('signalling the warning', () => {
  const limited = game({ limit: 60_000 });

  it('signals the warning and the end once each per turn', () => {
    expect(alertDue(limited, T0 + 47_000, undefined)).toBeUndefined();
    expect(alertDue(limited, T0 + 48_000, undefined)).toBe('warning');
    const warned = { turn: 0, phase: 'warning' } as const;
    expect(alertDue(limited, T0 + 50_000, warned)).toBeUndefined();
    expect(alertDue(limited, T0 + 60_000, warned)).toBe('over');
    expect(
      alertDue(limited, T0 + 61_000, { turn: 0, phase: 'over' }),
    ).toBeUndefined();
  });

  it('signals again on the next turn', () => {
    const next = pass(limited, T0 + 10_000);
    expect(alertDue(next, T0 + 58_000, { turn: 0, phase: 'warning' })).toBe(
      'warning',
    );
  });

  it('only while fresh: a threshold crossed long ago shows but stays quiet', () => {
    expect(alertDue(limited, T0 + 48_000 + ALERT_FRESH_MS, undefined)).toBe(
      'warning',
    );
    expect(
      alertDue(limited, T0 + 48_000 + ALERT_FRESH_MS + 1, undefined),
    ).toBeUndefined();
    expect(alertDue(limited, T0 + 60_000 + ALERT_FRESH_MS, undefined)).toBe(
      'over',
    );
    expect(
      alertDue(limited, T0 + 60_000 + ALERT_FRESH_MS + 1, undefined),
    ).toBeUndefined();
  });

  it('stays quiet while paused or without a limit', () => {
    expect(
      alertDue(pause(limited, T0 + 50_000), T0 + 50_000, undefined),
    ).toBeUndefined();
    expect(alertDue(game(), T0 + 50_000, undefined)).toBeUndefined();
  });
});

describe('a backgrounded tab', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads the right time however rarely the page looks', () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const state = game({ limit: 60_000 });
    const readings: number[] = [];
    // The browser throttles timers in a hidden tab: one reading a minute instead of four a second.
    const timer = setInterval(
      () => readings.push(turnTime(state, Date.now())),
      60_000,
    );
    vi.advanceTimersByTime(180_000);
    clearInterval(timer);
    expect(readings).toEqual([60_000, 120_000, 180_000]);
    expect(turnStatus(state, Date.now()).phase).toBe('over');
  });
});

describe('formatting a duration', () => {
  it('shows minutes and seconds, hours when there are any', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(999)).toBe('0:00');
    expect(formatDuration(65_000)).toBe('1:05');
    expect(formatDuration(720_000)).toBe('12:00');
    expect(formatDuration(3_599_999)).toBe('59:59');
    expect(formatDuration(3_600_000)).toBe('1:00:00');
    expect(formatDuration(3_723_000)).toBe('1:02:03');
  });

  it('rounds what is left up, so it reads 0:00 only when it is gone', () => {
    expect(formatDuration(1, true)).toBe('0:01');
    expect(formatDuration(1_000, true)).toBe('0:01');
    expect(formatDuration(1_001, true)).toBe('0:02');
    expect(formatDuration(0, true)).toBe('0:00');
  });

  it('shows nothing below zero', () => {
    expect(formatDuration(-5_000)).toBe('0:00');
  });

  it("shows a turn's time, what is left of its limit, or how far over it is", () => {
    expect(formatTurn({ elapsed: 65_500, phase: 'ok' })).toBe('1:05');
    expect(formatTurn({ elapsed: 500, remaining: 59_500, phase: 'ok' })).toBe(
      '1:00',
    );
    expect(
      formatTurn({ elapsed: 59_999, remaining: 1, phase: 'warning' }),
    ).toBe('0:01');
    expect(formatTurn({ elapsed: 60_000, remaining: 0, phase: 'over' })).toBe(
      '+0:00',
    );
    expect(
      formatTurn({ elapsed: 72_500, remaining: -12_500, phase: 'over' }),
    ).toBe('+0:12');
  });
});

describe('storing the clock', () => {
  const played = pause(
    nextRound(pass(game({ limit: 30_000 }), T0 + 5_000), T0 + 6_000),
    T0 + 7_000,
  );

  it('reads back what it stored, running or paused', () => {
    expect(parseClock(serializeClock(played))).toEqual(played);
    expect(parseClock(serializeClock(played))).not.toHaveProperty('since');
    const live = pass(game(), T0 + 1_000);
    expect(parseClock(serializeClock(live))).toEqual(live);
    expect(parseClock(serializeClock(live))?.since).toBe(T0 + 1_000);
  });

  it('survives a reload mid-turn: the time keeps counting from when the turn began', () => {
    const live = game();
    const reloaded = parseClock(serializeClock(live))!;
    expect(turnTime(reloaded, T0 + 42_000)).toBe(42_000);
  });

  it('drops fields it does not know', () => {
    const extra = {
      ...(JSON.parse(serializeClock(played)) as Record<string, unknown>),
      surprise: 1,
      players: [{ ...ANA, id: 'x' }, BEN, CAT],
      history: played.history.map((entry) => ({ ...entry, extra: true })),
    };
    expect(parseClock(JSON.stringify(extra))).toEqual(played);
  });

  it('keeps no more history than an undo can use', () => {
    const long = {
      ...(JSON.parse(serializeClock(played)) as Record<string, unknown>),
      history: Array.from({ length: UNDO_DEPTH + 3 }, () => played.history[0]),
    };
    expect(parseClock(JSON.stringify(long))?.history).toHaveLength(UNDO_DEPTH);
  });

  it('is nothing when there is nothing or it is not JSON', () => {
    expect(parseClock('')).toBeUndefined();
    expect(parseClock('{')).toBeUndefined();
    expect(parseClock('null')).toBeUndefined();
    expect(parseClock('42')).toBeUndefined();
  });

  const base = JSON.parse(serializeClock(played)) as Record<string, unknown>;
  const broken: [string, Record<string, unknown>][] = [
    ['no players', { players: undefined }],
    ['players not a list', { players: 'Ana' }],
    ['an empty list of players', { players: [] }],
    [
      'too many players',
      {
        players: Array.from({ length: MAX_CLOCK_PLAYERS + 1 }, () => ANA),
        used: Array.from({ length: MAX_CLOCK_PLAYERS + 1 }, () => 0),
        history: [],
      },
    ],
    ['a player that is not an object', { players: ['Ana', BEN, CAT] }],
    ['a player that is null', { players: [null, BEN, CAT] }],
    ['a player without a name', { players: [{ colour: '#fff' }, BEN, CAT] }],
    ['a player without a colour', { players: [{ name: 'A' }, BEN, CAT] }],
    ['a negative current player', { current: -1 }],
    ['a current player past the last', { current: 3 }],
    ['a fractional current player', { current: 0.5 }],
    ['round 0', { round: 0 }],
    ['a fractional round', { round: 1.5 }],
    ['times that are not a list', { used: 5 }],
    ['too few times', { used: [0, 0] }],
    ['a negative time', { used: [0, -1, 0] }],
    ['an infinite time', { used: [0, Infinity, 0] }],
    ['a time that is text', { used: [0, '1', 0] }],
    ['a negative turn time', { turnUsed: -1 }],
    ['a negative turn count', { turn: -1 }],
    ['a missing turn count', { turn: undefined }],
    ['a negative limit', { limit: -1 }],
    ['a limit that is text', { limit: '60' }],
    ['a signal that is not a boolean', { signal: 'yes' }],
    ['a start that is not a time', { since: 'now' }],
    ['a negative start', { since: -1 }],
    ['history that is not a list', { history: {} }],
    ['a history entry that is null', { history: [null] }],
    ['a history entry that is text', { history: ['x'] }],
    [
      'a history entry for other players',
      { history: [{ ...base, used: [0] }] },
    ],
  ];
  for (const [what, change] of broken)
    it(`refuses ${what}`, () => {
      expect(
        parseClock(JSON.stringify({ ...base, ...change })),
      ).toBeUndefined();
      // The same field broken inside a history entry is refused too.
      if (!('players' in change) && !('history' in change)) {
        const snapshotFields = ['current', 'round', 'used', 'turnUsed', 'turn'];
        if (Object.keys(change).some((key) => snapshotFields.includes(key)))
          expect(
            parseClock(
              JSON.stringify({ ...base, history: [{ ...base, ...change }] }),
            ),
          ).toBeUndefined();
      }
    });

  it('accepts the edges of what is valid', () => {
    const edge = {
      ...base,
      current: 2,
      round: 1,
      used: [0, 0, 0],
      turnUsed: 0,
      turn: 0,
      limit: 0,
      signal: false,
      since: 0,
    };
    expect(parseClock(JSON.stringify(edge))).toMatchObject({
      current: 2,
      since: 0,
      signal: false,
    });
    const many = Array.from({ length: MAX_CLOCK_PLAYERS }, () => ANA);
    expect(
      parseClock(
        JSON.stringify({
          ...edge,
          players: many,
          used: many.map(() => 0),
          history: [],
        }),
      )?.players,
    ).toHaveLength(MAX_CLOCK_PLAYERS);
  });
});

describe('a list of players handed over', () => {
  it('reads back a list of names and colours', () => {
    expect(parseRoster(JSON.stringify([ANA, { ...BEN, id: 'b' }]))).toEqual([
      ANA,
      BEN,
    ]);
    expect(parseRoster(JSON.stringify([CAT]))).toEqual([CAT]);
    const many = Array.from({ length: MAX_CLOCK_PLAYERS }, () => ANA);
    expect(parseRoster(JSON.stringify(many))).toHaveLength(MAX_CLOCK_PLAYERS);
  });

  it('refuses anything else', () => {
    expect(parseRoster('')).toBeUndefined();
    expect(parseRoster('{}')).toBeUndefined();
    expect(parseRoster('[]')).toBeUndefined();
    expect(parseRoster(JSON.stringify([ANA, 'Ben']))).toBeUndefined();
    expect(
      parseRoster(
        JSON.stringify(
          Array.from({ length: MAX_CLOCK_PLAYERS + 1 }, () => ANA),
        ),
      ),
    ).toBeUndefined();
  });
});

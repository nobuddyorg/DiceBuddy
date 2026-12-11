/**
 * The game-night turn clock as a pure state machine: a chess clock for any number of players, with a round counter.
 *
 * Time is never counted in ticks. The clock keeps what each player has used up to the start of the running stretch
 * and the moment that stretch began (`since`, wall-clock milliseconds), and every reading is worked out from a `now`
 * passed in. A tab the browser throttles in the background, or a page reloaded mid-game, reads the right time as soon
 * as it looks again. Wall-clock time rather than `performance.now()`, because the state outlives the page.
 */

/** A player on the clock: a copy taken when the game starts, so editing the session's players does not upset it. */
export interface ClockPlayer {
  readonly name: string;
  readonly colour: string;
}

/** What an undo goes back to: whose turn it was, the round and the times, as they stood right after the change. */
export interface ClockSnapshot {
  readonly current: number;
  readonly round: number;
  /** Milliseconds each player has used, the running stretch left out. */
  readonly used: readonly number[];
  /** Milliseconds of the current turn, the running stretch left out. */
  readonly turnUsed: number;
  /** Counts the turns of the game, so a warning is given once per turn. */
  readonly turn: number;
}

export interface ClockState extends ClockSnapshot {
  readonly players: readonly ClockPlayer[];
  /** The time a turn may take (ms); 0 for no limit. */
  readonly limit: number;
  /** A sound and a buzz when the warning starts, as far as Settings → Feedback allow them. */
  readonly signal: boolean;
  /** When the running stretch began (ms since the epoch); undefined while paused. */
  readonly since?: number;
  /** The changes that can be undone, the latest last. */
  readonly history: readonly ClockSnapshot[];
}

export interface ClockOptions {
  readonly limit: number;
  readonly signal: boolean;
}

export const MAX_CLOCK_PLAYERS = 20;
/** How many changes an undo can go back. */
export const UNDO_DEPTH = 50;
/** The share of the limit left when the warning starts: a fifth (12 s of a minute). */
export const WARNING_SHARE = 0.2;
/** The per-turn limits offered (ms); 0 is none. */
export const LIMITS = [0, 30_000, 60_000, 120_000, 180_000, 300_000] as const;
/** A threshold crossed longer ago than this (a reload, a return to the tab) is shown, not signalled. */
export const ALERT_FRESH_MS = 5_000;

/** A new game: the first player's turn, round 1, the clock running. */
export function startClock(
  players: readonly ClockPlayer[],
  options: ClockOptions,
  now: number,
): ClockState {
  if (players.length < 1 || players.length > MAX_CLOCK_PLAYERS)
    throw new RangeError(`1 to ${MAX_CLOCK_PLAYERS} players`);
  return {
    players: players.map(({ name, colour }) => ({ name, colour })),
    limit: Math.max(0, options.limit),
    signal: options.signal,
    current: 0,
    round: 1,
    used: players.map(() => 0),
    turnUsed: 0,
    turn: 0,
    since: now,
    history: [],
  };
}

/** Whether the clock runs. */
export function running(state: ClockState): boolean {
  return state.since !== undefined;
}

/** The running stretch so far; never negative, should the system clock have been set back. */
function stretch(state: ClockState, now: number): number {
  return state.since === undefined ? 0 : Math.max(0, now - state.since);
}

/** The running stretch booked to the current player and turn, and a new stretch begun at `now` if it runs. */
function commit(state: ClockState, now: number): ClockState {
  const live = stretch(state, now);
  return {
    ...state,
    used: state.used.map((used, index) =>
      index === state.current ? used + live : used,
    ),
    turnUsed: state.turnUsed + live,
    since: running(state) ? now : undefined,
  };
}

function snapshot(state: ClockSnapshot): ClockSnapshot {
  return {
    current: state.current,
    round: state.round,
    used: state.used,
    turnUsed: state.turnUsed,
    turn: state.turn,
  };
}

/** `state` with its snapshot pushed onto the undo history, the oldest dropped beyond `UNDO_DEPTH`. */
function remember(state: ClockState): ClockState {
  return {
    ...state,
    history: [...state.history, snapshot(state)].slice(-UNDO_DEPTH),
  };
}

export function pause(state: ClockState, now: number): ClockState {
  if (!running(state)) return state;
  return { ...commit(state, now), since: undefined };
}

export function resume(state: ClockState, now: number): ClockState {
  if (running(state)) return state;
  return { ...state, since: now };
}

/** The tap: the next player's turn; past the last player a new round begins. A paused clock stays paused. */
export function pass(state: ClockState, now: number): ClockState {
  const committed = remember(commit(state, now));
  const current = (state.current + 1) % state.players.length;
  return {
    ...committed,
    current,
    round: current === 0 ? state.round + 1 : state.round,
    turnUsed: 0,
    turn: state.turn + 1,
  };
}

/** One round on by hand, for games whose rounds do not end with the last player; whose turn it is stays. */
export function nextRound(state: ClockState, now: number): ClockState {
  const committed = remember(commit(state, now));
  return { ...committed, round: state.round + 1 };
}

export function canUndo(state: ClockState): boolean {
  return state.history.length > 0;
}

/**
 * Takes back the last pass or round. The time since then was booked to whoever had the turn; it goes to whoever has
 * it again, so a mistaken tap costs nobody anything.
 */
export function undo(state: ClockState, now: number): ClockState {
  const previous = state.history.at(-1);
  if (!previous) return state;
  const committed = commit(state, now);
  const total = (used: readonly number[]) =>
    used.reduce((sum, value) => sum + value, 0);
  const since = total(committed.used) - total(previous.used);
  return {
    ...committed,
    ...previous,
    used: previous.used.map((used, index) =>
      index === previous.current ? used + since : used,
    ),
    turnUsed: previous.turnUsed + since,
    history: state.history.slice(0, -1),
  };
}

/** The time `player` has used in the game so far, the running turn included. */
export function playerTime(
  state: ClockState,
  player: number,
  now: number,
): number {
  return (
    state.used[player] + (player === state.current ? stretch(state, now) : 0)
  );
}

/** The time the current turn has taken so far. */
export function turnTime(state: ClockState, now: number): number {
  return state.turnUsed + stretch(state, now);
}

export type TurnPhase = 'ok' | 'warning' | 'over';

/** How far into a turn the warning starts. */
export function warningAt(limit: number): number {
  return limit - limit * WARNING_SHARE;
}

export interface TurnStatus {
  readonly elapsed: number;
  /** What is left of the limit; negative once it is over; undefined without a limit. */
  readonly remaining?: number;
  readonly phase: TurnPhase;
}

/** The current turn: how long it has taken, what is left and whether it is time for the warning. */
export function turnStatus(state: ClockState, now: number): TurnStatus {
  const elapsed = turnTime(state, now);
  if (state.limit <= 0) return { elapsed, phase: 'ok' };
  return {
    elapsed,
    remaining: state.limit - elapsed,
    phase:
      elapsed >= state.limit
        ? 'over'
        : elapsed >= warningAt(state.limit)
          ? 'warning'
          : 'ok',
  };
}

/** What the big clock shows: the turn's time; with a limit what is left of it, and past it how far over ("+0:12"). */
export function formatTurn(status: TurnStatus): string {
  if (status.remaining === undefined) return formatDuration(status.elapsed);
  return status.remaining > 0
    ? formatDuration(status.remaining, true)
    : `+${formatDuration(-status.remaining)}`;
}

/** The signal given last: for which turn, and for which phase. */
export interface Alert {
  readonly turn: number;
  readonly phase: TurnPhase;
}

/**
 * The phase to signal now, if any: warning or over, once each per turn, and only while it is fresh. A threshold
 * crossed long ago – the page reloaded, or the tab came back from the background – shows, but makes no sound.
 */
export function alertDue(
  state: ClockState,
  now: number,
  last: Alert | undefined,
): TurnPhase | undefined {
  const { phase, elapsed } = turnStatus(state, now);
  if (phase === 'ok' || !running(state)) return undefined;
  if (last && last.turn === state.turn && last.phase === phase)
    return undefined;
  const crossed = phase === 'over' ? state.limit : warningAt(state.limit);
  return elapsed - crossed <= ALERT_FRESH_MS ? phase : undefined;
}

/** "1:05", "12:00", "1:02:03": a duration in whole seconds, rounded down (up for what is left, which counts down). */
export function formatDuration(ms: number, roundUp = false): string {
  const seconds = Math.max(
    0,
    roundUp ? Math.ceil(ms / 1000) : Math.floor(ms / 1000),
  );
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const rest = String(seconds % 60).padStart(2, '0');
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}`
    : `${minutes}:${rest}`;
}

const isTime = (value: unknown): value is number =>
  Number.isFinite(value) && (value as number) >= 0;
const isCount = (value: unknown, min: number): value is number =>
  Number.isInteger(value) && (value as number) >= min;

// Object(value): any JSON value as an object whose fields can be read; null and numbers simply have none.
function isSnapshot(value: unknown, players: number): value is ClockSnapshot {
  const v = Object(value) as Record<string, unknown>;
  return (
    isCount(v.current, 0) &&
    v.current < players &&
    isCount(v.round, 1) &&
    Array.isArray(v.used) &&
    v.used.length === players &&
    v.used.every(isTime) &&
    isTime(v.turnUsed) &&
    isCount(v.turn, 0)
  );
}

function isPlayer(value: unknown): value is ClockPlayer {
  const v = Object(value) as Record<string, unknown>;
  return typeof v.name === 'string' && typeof v.colour === 'string';
}

/**
 * The stored clock, checked field by field; anything malformed (hand-edited, from another version) is no game at
 * all rather than a broken one.
 */
export function parseClock(text: string): ClockState | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    // Not JSON: no game.
  }
  const v = Object(value) as Record<string, unknown>;
  // No players at all fails the check of whose turn it is.
  if (
    !Array.isArray(v.players) ||
    v.players.length > MAX_CLOCK_PLAYERS ||
    !v.players.every(isPlayer)
  )
    return undefined;
  const count = v.players.length;
  if (
    !isSnapshot(v, count) ||
    !isTime(v.limit) ||
    typeof v.signal !== 'boolean' ||
    !(v.since === undefined || isTime(v.since)) ||
    !Array.isArray(v.history) ||
    !v.history.every((entry) => isSnapshot(entry, count))
  )
    return undefined;
  const state: ClockState = {
    players: v.players.map(({ name, colour }) => ({ name, colour })),
    limit: v.limit,
    signal: v.signal,
    current: v.current,
    round: v.round,
    used: v.used,
    turnUsed: v.turnUsed,
    turn: v.turn,
    history: v.history.slice(-UNDO_DEPTH).map(snapshot),
  };
  return v.since === undefined ? state : { ...state, since: v.since };
}

/** A list of players handed over for the next game (the picker's order), checked as the stored clock is. */
export function parseRoster(text: string): ClockPlayer[] | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    // Not JSON: no list.
  }
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > MAX_CLOCK_PLAYERS ||
    !value.every(isPlayer)
  )
    return undefined;
  return value.map(({ name, colour }) => ({ name, colour }));
}

/** The clock as stored: JSON, read back by `parseClock`. */
export function serializeClock(state: ClockState): string {
  return JSON.stringify(state);
}

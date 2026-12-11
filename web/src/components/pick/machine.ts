import type { RandomSource } from '@/engine/random';

import { decide, type Outcome, type PickMode } from './selection';

/**
 * The round as a pure state machine, driven by pointer events and a clock passed in:
 * idle (fewer than two fingers) → settling (two or more, waiting for them to keep still) → countdown → result.
 * A finger put down or lifted during settling or the countdown starts the wait again.
 */
export type Phase = 'idle' | 'settling' | 'countdown' | 'result';

/** How long the fingers have to stay put before the countdown starts, and how long it runs (ms). */
export const SETTLE_MS = 1000;
export const COUNTDOWN_MS = 2500;
export const MAX_FINGERS = 10;
export const MIN_FINGERS = 2;

export interface Finger {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  /** Index into the ring colours; the lowest one not taken, so colours stay put while others come and go. */
  readonly colour: number;
  /** Placed with a mouse click or the keyboard form, not a touching finger. */
  readonly virtual: boolean;
  /** Lifted after the result: its ring stays where it was until the next round. */
  readonly lifted: boolean;
  /** A player's name, when the round was picked from the session's players. */
  readonly name?: string;
}

export interface PickState {
  readonly phase: Phase;
  readonly fingers: readonly Finger[];
  /** When the current phase started (settling or countdown), in the clock's milliseconds. */
  readonly since: number;
  /** The result, by index into `fingers`. */
  readonly outcome?: Outcome;
}

export const INITIAL: PickState = { phase: 'idle', fingers: [], since: 0 };

export interface Press {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly virtual?: boolean;
  readonly name?: string;
}

function freeColour(fingers: readonly Finger[]): number {
  const taken = new Set(fingers.map((finger) => finger.colour));
  let colour = 0;
  while (taken.has(colour)) colour++;
  return colour;
}

/** After the number of fingers changed: wait for stillness again, or rest with fewer than two. */
function changed(fingers: readonly Finger[], now: number): PickState {
  return {
    phase: fingers.length >= MIN_FINGERS ? 'settling' : 'idle',
    fingers,
    since: now,
  };
}

/** Whether any real finger still touches the screen. */
export function touching(state: PickState): boolean {
  return state.fingers.some((finger) => !finger.virtual && !finger.lifted);
}

/** A finger (or a click) goes down. After a result, the first touch once every finger is up starts a new round. */
export function press(state: PickState, finger: Press, now: number): PickState {
  if (state.phase === 'result') {
    // While anyone still holds on, the result stands; touches in between are ignored.
    if (touching(state)) return state;
    return press(INITIAL, finger, now);
  }
  if (
    state.fingers.length >= MAX_FINGERS ||
    state.fingers.some((other) => other.id === finger.id)
  )
    return state;
  return changed(
    [
      ...state.fingers,
      {
        id: finger.id,
        x: finger.x,
        y: finger.y,
        colour: freeColour(state.fingers),
        virtual: finger.virtual ?? false,
        lifted: false,
        ...(finger.name === undefined ? {} : { name: finger.name }),
      },
    ],
    now,
  );
}

/** A finger moves: its ring follows. Moving does not count as a change. */
export function move(
  state: PickState,
  id: string,
  x: number,
  y: number,
): PickState {
  const index = state.fingers.findIndex(
    (finger) => finger.id === id && !finger.lifted,
  );
  if (index === -1) return state;
  const fingers = [...state.fingers];
  fingers[index] = { ...fingers[index], x, y };
  return { ...state, fingers };
}

/** A finger lifts (or a placed one is clicked away). After the result its ring stays, marked lifted. */
export function release(state: PickState, id: string, now: number): PickState {
  const index = state.fingers.findIndex((finger) => finger.id === id);
  if (index === -1) return state;
  if (state.phase === 'result') {
    const fingers = [...state.fingers];
    fingers[index] = { ...fingers[index], lifted: true };
    return { ...state, fingers };
  }
  return changed(
    state.fingers.filter((finger) => finger.id !== id),
    now,
  );
}

/** The placed finger at (x, y) within `radius`, for a click that takes one away again. */
export function virtualAt(
  state: PickState,
  x: number,
  y: number,
  radius: number,
): Finger | undefined {
  return state.fingers.find(
    (finger) =>
      finger.virtual && Math.hypot(finger.x - x, finger.y - y) <= radius,
  );
}

/** Starts the wait again, as when a setting of the round changes mid-countdown. */
export function restart(state: PickState, now: number): PickState {
  if (state.phase === 'settling' || state.phase === 'countdown')
    return changed(state.fingers, now);
  return state;
}

export interface RoundOptions {
  readonly mode: PickMode;
  readonly teams: number;
}

/** Moves the clock on: settling turns into the countdown, the countdown into the result. */
export function tick(
  state: PickState,
  now: number,
  options: RoundOptions,
  source: RandomSource,
): PickState {
  if (state.phase === 'settling' && now - state.since >= SETTLE_MS)
    return { ...state, phase: 'countdown', since: now };
  if (state.phase === 'countdown' && now - state.since >= COUNTDOWN_MS)
    return {
      ...state,
      phase: 'result',
      since: now,
      outcome: decide(
        source,
        state.fingers.length,
        options.mode,
        options.teams,
      ),
    };
  return state;
}

/** When `tick` next has something to do, or undefined when nothing is pending. */
export function nextDeadline(state: PickState): number | undefined {
  if (state.phase === 'settling') return state.since + SETTLE_MS;
  if (state.phase === 'countdown') return state.since + COUNTDOWN_MS;
  return undefined;
}

/** Room kept free at the top of the stage for the status lines and a ring's badge (px). */
export const STATUS_ROOM = 130;
/** Room kept free around each ring for the ring itself and its label (px). */
const RING_ROOM = 76;

/**
 * Where the keyboard way puts its rings: an ellipse below the status lines, as wide as the stage allows but not much
 * wider than tall, so a phone gets a circle and a wide desktop window an oval.
 */
export function ringLayout(size: {
  readonly width: number;
  readonly height: number;
}): { cx: number; cy: number; rx: number; ry: number } {
  const room = Math.max(0, size.height - STATUS_ROOM);
  const ry = Math.max(24, room / 2 - RING_ROOM);
  const rx = Math.max(24, Math.min(size.width / 2 - 64, Math.max(ry, 220)));
  return { cx: size.width / 2, cy: STATUS_ROOM + room / 2, rx, ry };
}

/**
 * The keyboard way: `count` placed fingers around the stage (see `ringLayout`), decided at once. With names, each
 * ring carries a player's name.
 */
export function pickAtOnce(
  count: number,
  size: { readonly width: number; readonly height: number },
  options: RoundOptions,
  source: RandomSource,
  now: number,
  names: readonly string[] = [],
): PickState {
  const n = Math.max(MIN_FINGERS, Math.min(MAX_FINGERS, Math.round(count)));
  const { cx, cy, rx, ry } = ringLayout(size);
  const fingers: Finger[] = Array.from({ length: n }, (_, index) => {
    const angle = -Math.PI / 2 + (index / n) * Math.PI * 2;
    const name = names[index];
    return {
      id: `keyboard-${index}`,
      x: cx + rx * Math.cos(angle),
      y: cy + ry * Math.sin(angle),
      colour: index,
      virtual: true,
      lifted: false,
      ...(name === undefined ? {} : { name }),
    };
  });
  return {
    phase: 'result',
    fingers,
    since: now,
    outcome: decide(source, n, options.mode, options.teams),
  };
}

/** Each finger's place in the turn order (0 starts), by finger index. */
export function ranks(outcome: Outcome): number[] {
  const rank = new Array<number>(outcome.order.length);
  outcome.order.forEach((player, position) => {
    rank[player] = position;
  });
  return rank;
}

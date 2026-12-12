// The scripted throw: each die flies in from the viewer's side, drops, bounces a few times less each time, rolls out
// and rocks to rest. Its spin unwinds exactly to the resting orientation (orientation.ts), so the die ends showing the
// label the roll decided. Pure: times in seconds from the throw, positions in the table's units (y up, viewer at +z).

import {
  axisAngle,
  cross,
  multiply,
  normalize,
  type Quat,
  type Vec3,
} from './vec';

/** Bounce heights after the first drop and the fall it starts from. */
const DROP = 2.2;
const FIRST_IMPACT = 0.28;
const GRAVITY = (2 * DROP) / FIRST_IMPACT ** 2;
const BOUNCES = [0.4, 0.12, 0.03];
const ROCK = 0.13;

/** When the throw is over, at the latest: the last die's rock has died away. */
export const SETTLED = 0.95;
/** How long the settled dice stay on screen, the numbers already showing under them, before they give way. */
export const HOLD = 0.6;
/** The fade from the dice to the result. */
export const FADE = 0.15;
/** The whole animation: about 1.7 s; the numbers show at SETTLED, under the resting dice. A tap or any key ends it sooner; with "until tapped" the dice wait for it. */
export const TOTAL = SETTLED + HOLD + FADE;

export interface Flight {
  readonly delay: number;
  readonly from: Vec3;
  readonly to: Vec3;
  /** The axis the die tumbles about and how far it turns before it rests. */
  readonly axis: Vec3;
  readonly spin: number;
  /** A smaller turn about the vertical, so dice do not all roll alike. */
  readonly twist: number;
  readonly rockAxis: Vec3;
  readonly rest: Quat;
  /** When it touches down for good. */
  readonly land: number;
}

const bounceTime = (height: number) => 2 * Math.sqrt((2 * height) / GRAVITY);

/** The throw of the die number `index` to `to`, resting as `rest`. */
export function flight(
  index: number,
  to: Vec3,
  rest: Quat,
  random: () => number,
): Flight {
  const delay = Math.min(index * 0.022 + random() * 0.03, 0.08);
  const from: Vec3 = [
    to[0] * 0.35 + (random() - 0.5) * 2.5,
    0,
    to[2] + 6 + random() * 1.5,
  ];
  const direction = normalize([to[0] - from[0], 0, to[2] - from[2]]);
  // Rolling towards `to` turns the die about the horizontal axis across its path, tilted a little at random.
  const across = cross([0, 1, 0], direction);
  const axis = normalize([
    across[0] + (random() - 0.5) * 0.5,
    (random() - 0.5) * 0.6,
    across[2] + (random() - 0.5) * 0.5,
  ]);
  const land =
    delay + FIRST_IMPACT + BOUNCES.reduce((sum, h) => sum + bounceTime(h), 0);
  return {
    delay,
    from,
    to,
    axis,
    spin: Math.PI * 2 * (1.6 + random() * 1.1),
    twist: (random() - 0.5) * 1.6,
    rockAxis: normalize([random() - 0.5, 0, random() - 0.5]),
    rest,
    land,
  };
}

const easeOut = (t: number, power: number) =>
  1 - (1 - Math.min(Math.max(t, 0), 1)) ** power;

/** The share of the way from `from` to `to` covered: fast in the air, slowing as it rolls out. */
export function progress(f: Flight, time: number): number {
  return easeOut((time - f.delay) / (f.land - f.delay + 0.06), 2.3);
}

/** The height of the lowest point above the table. */
export function height(f: Flight, time: number): number {
  let t = time - f.delay;
  // Stryker disable next-line EqualityOperator: at t = 0 the fall gives DROP too
  if (t < 0) return DROP;
  // Stryker disable next-line EqualityOperator: at the impact the fall and the first bounce are both at 0
  if (t < FIRST_IMPACT) return DROP - (GRAVITY * t * t) / 2;
  t -= FIRST_IMPACT;
  for (const h of BOUNCES) {
    const duration = bounceTime(h);
    // Stryker disable next-line EqualityOperator: at the end of a bounce it and the next are both at 0
    if (t < duration) {
      const s = t / duration;
      return 4 * h * s * (1 - s);
    }
    t -= duration;
  }
  return 0;
}

/** The die's orientation: the rest orientation, turned back by what is still left of the tumble and rock. */
export function orientation(f: Flight, time: number): Quat {
  const t = time - f.delay;
  const left = 1 - easeOut(t / (f.land - f.delay + 0.04), 2.2);
  let q = multiply(
    axisAngle(f.axis, f.spin * left),
    multiply(axisAngle([0, 1, 0], f.twist * left), f.rest),
  );
  const since = time - f.land;
  // Stryker disable next-line EqualityOperator: at 0 and at ROCK the rock's sine is 0, a turn by nothing
  if (since > 0 && since < ROCK) {
    const rock =
      0.07 * Math.exp(-since / 0.04) * Math.sin((since / ROCK) * Math.PI * 2);
    q = multiply(axisAngle(f.rockAxis, rock), q);
  }
  return q;
}

/** Where the die's centre is above the table plane's origin, before lifting it by its lowest point. */
export function position(f: Flight, time: number): Vec3 {
  const p = progress(f, time);
  if (p === 1) return [f.to[0], height(f, time), f.to[2]];
  return [
    f.from[0] + (f.to[0] - f.from[0]) * p,
    height(f, time),
    f.from[2] + (f.to[2] - f.from[2]) * p,
  ];
}

/** Every touch-down and how hard it is (0–1): for the clatter and the buzz. */
export function impacts(f: Flight): { time: number; strength: number }[] {
  const hits = [{ time: f.delay + FIRST_IMPACT, strength: 1 }];
  let time = f.delay + FIRST_IMPACT;
  for (const h of BOUNCES) {
    time += bounceTime(h);
    hits.push({ time, strength: Math.sqrt(h / DROP) * 1.4 });
  }
  return hits;
}

/** How many dice side by side on a screen of `aspect` (width / height): a balanced block, rows about equally full. */
export function columnsFor(count: number, aspect: number): number {
  const wide = Math.max(
    Math.min(count, 2),
    Math.round(Math.sqrt(count * aspect * 2.2)),
  );
  const columns = Math.min(count, wide);
  return Math.ceil(count / Math.ceil(count / columns));
}

/**
 * Where `count` dice come to rest: rows centred on the origin, at most `columns` wide, `gap` apart, nudged a little so
 * they do not line up like a grid.
 */
export function layout(
  count: number,
  columns: number,
  random: () => number,
  gap = 2.3,
): Vec3[] {
  const perRow = Math.max(1, Math.min(columns, count));
  const rows = Math.ceil(count / perRow);
  const spots: Vec3[] = [];
  // Stryker disable next-line EqualityOperator: one row more holds no dice (count - rows * perRow is at most 0)
  for (let row = 0; row < rows; row++) {
    const inRow = Math.min(perRow, count - row * perRow);
    for (let column = 0; column < inRow; column++) {
      spots.push([
        (column - (inRow - 1) / 2) * gap + (random() - 0.5) * 0.35,
        0,
        (row - (rows - 1) / 2) * gap * 0.92 + (random() - 0.5) * 0.3,
      ]);
    }
  }
  return spots;
}

/** How bright the landing glow is `since` seconds after touch-down: a quick swell, then a slow fade to a faint rest. */
export function glow(since: number): number {
  // Stryker disable next-line EqualityOperator: the swell starts at 0 too
  if (since <= 0) return 0;
  // Stryker disable next-line EqualityOperator: the swell and the fade meet at 1
  if (since < 0.08) return since / 0.08;
  return 0.18 + 0.82 * Math.exp(-(since - 0.08) / 0.18);
}

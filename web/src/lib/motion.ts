/** The arithmetic behind the motion system: easing curves, count-ups, the celebration's particles and buzz. */

/** Fast out of the gate, a long gentle landing: what numbers and gauges settle with. */
export function easeOutExpo(t: number): number {
  // Stryker disable next-line EqualityOperator: at 0 the curve below gives 1 − 2⁰ = 0 as well.
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 1 - 2 ** (-10 * t);
}

/** Where a count-up from `from` to `to` stands after `elapsed` of `duration` milliseconds. */
export function countUpValue(
  from: number,
  to: number,
  elapsed: number,
  duration: number,
): number {
  if (duration <= 0 || elapsed >= duration) return to;
  return from + (to - from) * easeOutExpo(Math.max(0, elapsed) / duration);
}

/** A value rounded to as many decimals as the target has (up to `max`), so 12 counts 1, 2, 3 and 0.25 counts 0.01, 0.02. */
export function roundLike(value: number, target: number, max = 3): number {
  const text = String(target);
  const decimals = Math.min(
    max,
    text.includes('.') ? text.split('.')[1].length : 0,
  );
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * The buzz of a rare roll: three quick taps rising into a longer swell, distinct from a roll's plain clatter.
 * Rarer rolls get one more swell.
 */
export function celebrationPattern(probability: number): number[] {
  const base = [12, 50, 12, 50, 24, 70, 90];
  return probability <= 0.01 ? [...base, 60, 140] : base;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds lived of `ttl`. */
  age: number;
  ttl: number;
  size: number;
  colour: number;
  spin: number;
  angle: number;
  /** A spark is a streak along its velocity, anything else a small rounded square. */
  spark: boolean;
}

/**
 * A burst of `count` particles from (x, y): a ring thrown outwards, slightly upwards, each a little different.
 * `random` is injected so the burst is reproducible in tests.
 */
export function burst(
  x: number,
  y: number,
  count: number,
  colours: number,
  random: () => number = Math.random,
): Particle[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2 + random() * 0.4;
    const speed = 220 + random() * 380;
    return {
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 160,
      age: 0,
      ttl: 0.9 + random() * 0.7,
      size: 2.5 + random() * 3.5,
      colour: index % colours,
      spin: (random() - 0.5) * 12,
      angle: random() * Math.PI,
      spark: random() < 0.45,
    };
  });
}

const GRAVITY = 900;
const DRAG = 2.6;

/** Moves every particle on by `dt` seconds (gravity, air drag) and drops the ones that have lived out. */
export function step(particles: readonly Particle[], dt: number): Particle[] {
  const drag = Math.exp(-DRAG * dt);
  return particles
    .map((particle) => ({
      ...particle,
      vx: particle.vx * drag,
      vy: particle.vy * drag + GRAVITY * dt,
      x: particle.x + particle.vx * dt,
      y: particle.y + particle.vy * dt,
      age: particle.age + dt,
      angle: particle.angle + particle.spin * dt,
    }))
    .filter((particle) => particle.age < particle.ttl);
}

/** How opaque a particle is over its life: in quickly, out slowly. */
export function particleAlpha(particle: Particle): number {
  const life = particle.age / particle.ttl;
  // Stryker disable next-line EqualityOperator: at 0.08 of its life both branches give 1.
  if (life < 0.08) return life / 0.08;
  return Math.max(0, 1 - ((life - 0.08) / 0.92) ** 1.6);
}

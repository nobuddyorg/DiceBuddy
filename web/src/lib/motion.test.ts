import { describe, expect, it } from 'vitest';

import {
  burst,
  celebrationPattern,
  countUpValue,
  easeOutExpo,
  particleAlpha,
  roundLike,
  step,
} from './motion';

/** A fixed sequence standing in for Math.random. */
function sequence(...values: number[]) {
  let index = 0;
  return () => values[index++ % values.length];
}

describe('easeOutExpo', () => {
  it('runs from 0 to 1, clamped, front-loaded', () => {
    expect(easeOutExpo(-1)).toBe(0);
    expect(easeOutExpo(0)).toBe(0);
    expect(easeOutExpo(1)).toBe(1);
    expect(easeOutExpo(2)).toBe(1);
    expect(easeOutExpo(0.5)).toBeGreaterThan(0.9);
    expect(easeOutExpo(0.5)).toBe(1 - 2 ** -5);
  });
});

describe('countUpValue', () => {
  it('starts at from, ends exactly at to and moves between', () => {
    expect(countUpValue(0, 100, 0, 600)).toBe(0);
    expect(countUpValue(0, 100, 600, 600)).toBe(100);
    expect(countUpValue(0, 100, 900, 600)).toBe(100);
    const middle = countUpValue(0, 100, 300, 600);
    expect(middle).toBeGreaterThan(50);
    expect(middle).toBeLessThan(100);
  });

  it('counts down as well, and jumps with no duration', () => {
    expect(countUpValue(10, 0, 300, 600)).toBeLessThan(10);
    expect(countUpValue(10, 0, 0, 0)).toBe(0);
    expect(countUpValue(10, 0, -5, 600)).toBe(10);
    // No duration is the end at once, even before it starts.
    expect(countUpValue(10, 0, -5, 0)).toBe(0);
    // The end is the target exactly, not the sum that comes a hair off it.
    // (0.7 + (0.1 − 0.7) · 1 is 0.09999999999999998.)
    expect(countUpValue(0.7, 0.1, 600, 600)).toBe(0.1);
    expect(countUpValue(0.7, 0.1, 900, 600)).toBe(0.1);
  });
});

describe('roundLike', () => {
  it('keeps as many decimals as the target shows', () => {
    expect(roundLike(7.6, 12)).toBe(8);
    expect(roundLike(0.123456, 0.25)).toBe(0.12);
    expect(roundLike(0.123456, 0.1234567)).toBe(0.123);
  });
});

describe('celebrationPattern', () => {
  it('rises from taps to a swell, with one more for a 1 % roll', () => {
    const rare = celebrationPattern(0.04);
    expect(rare.length % 2).toBe(1);
    expect(rare.at(-1)).toBeGreaterThan(rare[0]);
    expect(celebrationPattern(0.005).length).toBe(rare.length + 2);
    expect(celebrationPattern(0.01)).toEqual([
      12, 50, 12, 50, 24, 70, 90, 60, 140,
    ]);
  });
});

describe('particles', () => {
  it('burst outwards from one point, in every colour', () => {
    const particles = burst(100, 50, 12, 3, sequence(0.5));
    expect(particles).toHaveLength(12);
    expect(particles.every((p) => p.x === 100 && p.y === 50)).toBe(true);
    expect(new Set(particles.map((p) => p.colour))).toEqual(new Set([0, 1, 2]));
    const directions = new Set(particles.map((p) => Math.sign(p.vx)));
    expect(directions).toEqual(new Set([1, -1]));
  });

  it('take every draw where it belongs', () => {
    // Seven draws a particle: angle, speed, life, size, spin, turn, and whether it is a spark (below 0.45).
    const particles = burst(
      10,
      20,
      2,
      2,
      sequence(
        0.1,
        0.2,
        0.3,
        0.4,
        0.6,
        0.7,
        0.45,
        0.5,
        0.5,
        0.5,
        0.5,
        0.5,
        0.5,
        0.3,
      ),
    );
    const angle = [0.04, Math.PI + 0.2];
    const speed = [296, 410];
    expect(particles).toEqual([
      {
        x: 10,
        y: 20,
        vx: Math.cos(angle[0]) * speed[0],
        vy: Math.sin(angle[0]) * speed[0] - 160,
        age: 0,
        ttl: 0.9 + 0.3 * 0.7,
        size: 2.5 + 0.4 * 3.5,
        colour: 0,
        spin: (0.6 - 0.5) * 12,
        angle: 0.7 * Math.PI,
        spark: false,
      },
      {
        x: 10,
        y: 20,
        vx: Math.cos(angle[1]) * speed[1],
        vy: Math.sin(angle[1]) * speed[1] - 160,
        age: 0,
        ttl: 0.9 + 0.5 * 0.7,
        size: 2.5 + 0.5 * 3.5,
        colour: 1,
        spin: 0,
        angle: 0.5 * Math.PI,
        spark: true,
      },
    ]);
  });

  it('move by their speed, under gravity and drag, and are gone the moment their time is up', () => {
    const particle = {
      x: 1,
      y: 2,
      vx: 10,
      vy: -20,
      age: 0,
      ttl: 1,
      size: 3,
      colour: 0,
      spin: 4,
      angle: 0.5,
      spark: false,
    };
    const drag = Math.exp(-2.6 * 0.25);
    expect(step([particle], 0.25)).toEqual([
      {
        ...particle,
        vx: 10 * drag,
        vy: -20 * drag + 900 * 0.25,
        x: 1 + 10 * 0.25,
        y: 2 - 20 * 0.25,
        age: 0.25,
        angle: 0.5 + 4 * 0.25,
      },
    ]);
    expect(step([particle], 1)).toEqual([]);
  });

  it('fall, slow down and are dropped when their time is up', () => {
    const [particle] = burst(0, 0, 1, 1, sequence(0));
    const [later] = step([particle], 0.1);
    expect(later.x).toBeCloseTo(particle.vx * 0.1);
    expect(later.vy).toBeGreaterThan(particle.vy);
    expect(Math.abs(later.vx)).toBeLessThan(Math.abs(particle.vx));
    expect(step([particle], particle.ttl + 0.01)).toEqual([]);
  });

  it('fade in quickly and out slowly', () => {
    const [particle] = burst(0, 0, 1, 1, sequence(0));
    expect(particleAlpha({ ...particle, age: 0 })).toBe(0);
    expect(
      particleAlpha({ ...particle, age: particle.ttl * 0.04 }),
    ).toBeCloseTo(0.5);
    expect(particleAlpha({ ...particle, age: particle.ttl * 0.08 })).toBe(1);
    expect(particleAlpha({ ...particle, age: particle.ttl })).toBe(0);
  });
});

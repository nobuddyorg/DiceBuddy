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

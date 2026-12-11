import { describe, expect, it } from 'vitest';

import {
  columnsFor,
  flight,
  glow,
  height,
  impacts,
  layout,
  orientation,
  position,
  progress,
  SETTLED,
  TOTAL,
} from './motion';
import { restingQuaternion } from './orientation';
import { polyhedron } from './shapes';

/** A fixed sequence standing in for Math.random. */
function sequence(...values: number[]) {
  let index = 0;
  return () => values[index++ % values.length];
}

describe('a throw', () => {
  const rest = restingQuaternion(polyhedron('d20'), 7, 0.2);
  const throws = [0, 3, 11].flatMap((index) =>
    [sequence(0), sequence(0.99), sequence(0.3, 0.8, 0.1)].map((random) =>
      flight(index, [1.5, 0, -0.8], rest, random),
    ),
  );

  it('lasts about a second and a quarter in all', () => {
    expect(TOTAL).toBeGreaterThanOrEqual(0.9);
    expect(TOTAL).toBeLessThanOrEqual(1.35);
  });

  it('starts high, touches down a few times and rests by the time the dice settle', () => {
    for (const f of throws) {
      expect(height(f, 0)).toBeGreaterThan(2);
      expect(f.land).toBeLessThan(SETTLED - 0.1);
      const hits = impacts(f);
      expect(hits.length).toBeGreaterThanOrEqual(3);
      for (const hit of hits) expect(height(f, hit.time)).toBeCloseTo(0, 6);
      // Each bounce is softer than the one before.
      for (let i = 1; i < hits.length; i++)
        expect(hits[i].strength).toBeLessThan(hits[i - 1].strength);
      expect(hits.at(-1)!.time).toBeCloseTo(f.land, 9);
      expect(height(f, f.land + 0.01)).toBe(0);
    }
  });

  it('ends exactly in its resting orientation, on its spot', () => {
    for (const f of throws) {
      expect(orientation(f, SETTLED)).toEqual(rest);
      expect(position(f, SETTLED)).toEqual([1.5, 0, -0.8]);
      expect(progress(f, 0)).toBe(0);
    }
  });

  it('flies in from the viewer, and rocks a moment after touching down', () => {
    const f = throws[0];
    const start = position(f, 0.1);
    expect(start[2]).toBeGreaterThan(f.to[2]);
    const rocking = orientation(f, f.land + 0.06);
    expect(rocking).not.toEqual(rest);
    for (let i = 0; i < 4; i++) expect(rocking[i]).toBeCloseTo(rest[i], 1);
  });

  it('tumbles on the way', () => {
    const f = throws[0];
    const mid = orientation(f, f.delay + 0.2);
    const turned = Math.abs(mid[0] - rest[0]) + Math.abs(mid[3] - rest[3]);
    expect(turned).toBeGreaterThan(0.05);
  });

  it('glows on landing, then fades to a faint rest', () => {
    expect(glow(-0.1)).toBe(0);
    expect(glow(0.08)).toBeCloseTo(1, 9);
    expect(glow(0.04)).toBeCloseTo(0.5, 9);
    expect(glow(2)).toBeCloseTo(0.18, 2);
  });
});

describe('the resting layout', () => {
  it('centres balanced rows', () => {
    const spots = layout(5, 3, () => 0.5);
    expect(spots).toHaveLength(5);
    const xs = spots.map((s) => s[0]);
    expect(Math.min(...xs)).toBeCloseTo(-Math.max(...xs), 9);
    expect(new Set(spots.map((s) => s[2])).size).toBe(2);
  });

  it('fits a phone in columns, a wide screen in rows', () => {
    expect(columnsFor(1, 0.47)).toBe(1);
    expect(columnsFor(2, 0.47)).toBe(2);
    expect(columnsFor(12, 0.47)).toBe(4);
    expect(columnsFor(4, 1.45)).toBe(4);
    expect(columnsFor(5, 1.6)).toBe(3);
    expect(columnsFor(12, 1.78)).toBe(6);
  });
});

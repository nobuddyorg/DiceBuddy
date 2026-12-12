import { createHash } from 'node:crypto';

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
  FADE,
  HOLD,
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

  it('lasts under two seconds in all, the numbers showing after about one', () => {
    expect(SETTLED).toBeLessThanOrEqual(1);
    expect(TOTAL).toBeGreaterThanOrEqual(1.6);
    expect(TOTAL).toBeLessThanOrEqual(1.8);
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

/** Every number in `value`, close to the one in `expected`. */
function expectClose(value: unknown, expected: unknown, path = ''): void {
  if (typeof expected === 'number') {
    expect({
      path,
      close: Math.abs((value as number) - expected) < 1e-12,
    }).toEqual({
      path,
      close: true,
    });
    return;
  }
  if (Array.isArray(expected)) {
    expect((value as unknown[]).length).toBe(expected.length);
    expected.forEach((item, i) =>
      expectClose((value as unknown[])[i], item, `${path}[${i}]`),
    );
    return;
  }
  const record = expected as Record<string, unknown>;
  expect(Object.keys(value as object).sort()).toEqual(
    Object.keys(record).sort(),
  );
  for (const key of Object.keys(record))
    expectClose(
      (value as Record<string, unknown>)[key],
      record[key],
      `${path}.${key}`,
    );
}

describe('the throw, exactly', () => {
  const rest = restingQuaternion(polyhedron('d8'), 3, -0.4);
  const f = flight(
    1,
    [2, 0, -1],
    rest,
    sequence(0.1, 0.9, 0.3, 0.7, 0.2, 0.8, 0.4, 0.6, 0.05, 0.95),
  );

  it('adds up to the whole animation', () => {
    expect(TOTAL).toBeCloseTo(SETTLED + HOLD + FADE, 12);
    expect(TOTAL).toBeCloseTo(1.7, 12);
  });

  it('starts late by its place in the throw, from the viewer’s side, tumbling across its path', () => {
    expectClose(f, {
      delay: 0.025,
      from: [1.7, 0, 5.45],
      to: [2, 0, -1],
      axis: [-0.9743410521049111, -0.1951023145383951, 0.1122256701688891],
      spin: 12.817698026646356,
      twist: 0.16,
      rockAxis: [-Math.SQRT1_2, 0, Math.SQRT1_2],
      rest,
      land: 0.7399665362469875,
    });
    // Late dice wait at most 0.08 s.
    expect(flight(9, [0, 0, 0], rest, () => 0.5).delay).toBe(0.08);
  });

  it('drops from its full height and bounces 0.4, 0.12 and 0.03 high, each touch-down softer', () => {
    expect(height(f, f.delay - 0.05)).toBe(2.2);
    const hits = impacts(f);
    expectClose(hits, [
      { time: 0.305, strength: 1 },
      { time: 0.5437848023182837, strength: 0.5969620057957092 },
      { time: 0.6745726249374195, strength: 0.3269695565478396 },
      { time: 0.7399665362469875, strength: 0.1634847782739198 },
    ]);
    [0.4, 0.12, 0.03].forEach((peak, i) =>
      expect(height(f, (hits[i].time + hits[i + 1].time) / 2)).toBeCloseTo(
        peak,
        12,
      ),
    );
  });

  it('follows the same path as before, rock and all', () => {
    const samples: number[] = [];
    for (let step = -5; step <= 100; step++) {
      const time = step / 100;
      samples.push(
        ...position(f, time),
        ...orientation(f, time),
        height(f, time),
        progress(f, time),
      );
    }
    for (const offset of [-0.03, -0.01, 0.02, 0.05, 0.1])
      samples.push(...orientation(f, f.land + offset));
    const digest = createHash('sha256')
      .update(samples.map((x) => x.toPrecision(8)).join(' '))
      .digest('hex')
      .slice(0, 16);
    expect(digest).toBe('c5bc4b70ce02b280');
  });
});

describe('the resting layout, exactly', () => {
  it('spaces the dice 2.3 apart, rows a little closer, centred', () => {
    expectClose(
      layout(5, 3, () => 0.5),
      [
        [-2.3, 0, -1.058],
        [0, 0, -1.058],
        [2.3, 0, -1.058],
        [-1.15, 0, 1.058],
        [1.15, 0, 1.058],
      ],
    );
  });

  it('nudges each die by up to 0.175 across and 0.15 deep', () => {
    expectClose(layout(5, 3, sequence(0, 1)), [
      [-2.475, 0, -0.908],
      [-0.175, 0, -0.908],
      [2.125, 0, -0.908],
      [-1.325, 0, 1.208],
      [0.975, 0, 1.208],
    ]);
  });
});

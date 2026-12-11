import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { seededSource } from '@/engine/random';

import {
  COUNTDOWN_MS,
  INITIAL,
  MAX_FINGERS,
  move,
  nextDeadline,
  pickAtOnce,
  press,
  ranks,
  release,
  restart,
  ringLayout,
  SETTLE_MS,
  STATUS_ROOM,
  tick,
  touching,
  virtualAt,
  type PickState,
} from './machine';

const START = { mode: 'start', teams: 2 } as const;
const source = seededSource(7);

function withFingers(count: number, now = 0): PickState {
  let state = INITIAL;
  for (let index = 0; index < count; index++)
    state = press(state, { id: `f${index}`, x: index * 100, y: 50 }, now);
  return state;
}

/** Runs the clock until the round has a result. */
function decided(state: PickState, from: number): PickState {
  const countdown = tick(state, from + SETTLE_MS, START, source);
  return tick(countdown, from + SETTLE_MS + COUNTDOWN_MS, START, source);
}

describe('the picking round', () => {
  it('rests with fewer than two fingers', () => {
    const one = withFingers(1);
    expect(one.phase).toBe('idle');
    expect(nextDeadline(one)).toBeUndefined();
    expect(tick(one, 10_000, START, source)).toBe(one);
  });

  it('waits for stillness, counts down, then picks exactly one', () => {
    const three = withFingers(3, 100);
    expect(three.phase).toBe('settling');
    expect(nextDeadline(three)).toBe(100 + SETTLE_MS);
    expect(tick(three, 100 + SETTLE_MS - 1, START, source)).toBe(three);

    const countdown = tick(three, 100 + SETTLE_MS, START, source);
    expect(countdown.phase).toBe('countdown');
    expect(nextDeadline(countdown)).toBe(100 + SETTLE_MS + COUNTDOWN_MS);
    expect(
      tick(countdown, 100 + SETTLE_MS + COUNTDOWN_MS - 1, START, source),
    ).toBe(countdown);

    const result = decided(three, 100);
    expect(result.phase).toBe('result');
    expect(result.outcome?.order).toHaveLength(3);
    expect(nextDeadline(result)).toBeUndefined();
    expect(ranks(result.outcome!).filter((rank) => rank === 0)).toHaveLength(1);
    expect(ranks({ mode: 'order', order: [2, 0, 1] })).toEqual([1, 2, 0]);
  });

  it('moving does not restart the wait; adding or lifting a finger does', () => {
    const two = withFingers(2, 0);
    const countdown = tick(two, SETTLE_MS, START, source);
    const moved = move(countdown, 'f0', 10, 20);
    expect(moved.phase).toBe('countdown');
    expect(moved.since).toBe(countdown.since);
    expect(moved.fingers[0]).toMatchObject({ x: 10, y: 20 });

    const added = press(moved, { id: 'f2', x: 0, y: 0 }, SETTLE_MS + 500);
    expect(added.phase).toBe('settling');
    expect(added.since).toBe(SETTLE_MS + 500);

    const lifted = release(
      tick(added, SETTLE_MS * 2 + 500, START, source),
      'f2',
      SETTLE_MS * 2 + 900,
    );
    expect(lifted.phase).toBe('settling');
    expect(lifted.since).toBe(SETTLE_MS * 2 + 900);

    expect(release(lifted, 'f1', 0).phase).toBe('idle');
  });

  it('ignores unknown fingers, repeated presses and an eleventh finger', () => {
    const two = withFingers(2);
    expect(move(two, 'nobody', 1, 1)).toBe(two);
    expect(release(two, 'nobody', 1)).toBe(two);
    expect(press(two, { id: 'f0', x: 0, y: 0 }, 1)).toBe(two);
    const full = withFingers(MAX_FINGERS);
    expect(press(full, { id: 'extra', x: 0, y: 0 }, 1)).toBe(full);
  });

  it('gives every finger a colour of its own, reusing the one a lifted finger left', () => {
    fc.assert(
      fc.property(
        fc.array(fc.boolean(), { minLength: 1, maxLength: 40 }),
        (moves) => {
          let state = INITIAL;
          let next = 0;
          for (const add of moves) {
            if (add || state.fingers.length === 0)
              state = press(state, { id: `p${next++}`, x: 0, y: 0 }, 0);
            else state = release(state, state.fingers[0].id, 0);
          }
          const colours = state.fingers.map((finger) => finger.colour);
          expect(new Set(colours).size).toBe(colours.length);
          expect(Math.max(...colours, 0)).toBeLessThan(MAX_FINGERS);
        },
      ),
    );
    const three = withFingers(3);
    const gap = release(three, 'f1', 0);
    expect(press(gap, { id: 'new', x: 0, y: 0 }, 0).fingers[2].colour).toBe(1);
  });

  it('keeps the result while fingers lift, and starts anew on the next touch once all are up', () => {
    const result = decided(withFingers(3), 0);
    const ignored = press(result, { id: 'late', x: 0, y: 0 }, 5000);
    expect(ignored).toBe(result);

    let state = release(result, 'f0', 5000);
    expect(state.phase).toBe('result');
    expect(state.fingers[0].lifted).toBe(true);
    expect(touching(state)).toBe(true);
    // A lifted finger's ring stays put.
    expect(move(state, 'f0', 999, 999).fingers[0].x).toBe(0);
    state = release(release(state, 'f1', 5001), 'f2', 5002);
    expect(touching(state)).toBe(false);

    const again = press(state, { id: 'g', x: 1, y: 2 }, 6000);
    expect(again.phase).toBe('idle');
    expect(again.fingers.map((finger) => finger.id)).toEqual(['g']);
    expect(again.outcome).toBeUndefined();
  });

  it('restarts the wait when a setting changes mid-round, and leaves other phases alone', () => {
    const countdown = tick(withFingers(2), SETTLE_MS, START, source);
    expect(restart(countdown, 4000)).toMatchObject({
      phase: 'settling',
      since: 4000,
    });
    expect(restart(withFingers(2), 4000)).toMatchObject({
      phase: 'settling',
      since: 4000,
    });
    const idle = withFingers(1);
    expect(restart(idle, 4000)).toBe(idle);
  });

  it('finds a placed finger near a click, and only placed ones', () => {
    let state = press(INITIAL, { id: 'm1', x: 100, y: 100, virtual: true }, 0);
    state = press(state, { id: 't1', x: 300, y: 300 }, 0);
    expect(virtualAt(state, 120, 110, 56)?.id).toBe('m1');
    expect(virtualAt(state, 200, 200, 56)).toBeUndefined();
    expect(virtualAt(state, 300, 300, 56)).toBeUndefined();
    // The edge of the radius still counts: 3–4–5 away with a radius of 5.
    expect(virtualAt(state, 103, 104, 5)?.id).toBe('m1');
    // Placed fingers never hold a result open.
    const result = decided(state, 0);
    expect(touching(release(result, 't1', 1))).toBe(false);
  });

  it('keeps a player name with its finger', () => {
    const state = press(INITIAL, { id: 'a', x: 0, y: 0, name: 'Ana' }, 0);
    expect(state.fingers[0].name).toBe('Ana');
    expect(withFingers(1).fingers[0]).not.toHaveProperty('name');
  });
});

describe('picking without touch', () => {
  it('places the players on a circle and decides at once', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 10 }),
        fc.constantFrom('start', 'order', 'teams'),
        (count, mode) => {
          const state = pickAtOnce(
            count,
            { width: 400, height: 600 },
            { mode, teams: 3 },
            source,
            0,
          );
          expect(state.phase).toBe('result');
          expect(state.fingers).toHaveLength(count);
          expect(state.outcome?.order).toHaveLength(count);
          for (const finger of state.fingers) {
            expect(finger.virtual).toBe(true);
            const { cx, cy, rx, ry } = ringLayout({ width: 400, height: 600 });
            expect(
              ((finger.x - cx) / rx) ** 2 + ((finger.y - cy) / ry) ** 2,
            ).toBeCloseTo(1);
          }
        },
      ),
    );
  });

  it('keeps the rings below the status lines and inside the stage, a circle on a phone and an oval on a desktop', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 320, max: 2560 }),
        fc.integer({ min: 420, max: 1600 }),
        (width, height) => {
          const { cx, cy, rx, ry } = ringLayout({ width, height });
          expect(cy - ry).toBeGreaterThanOrEqual(STATUS_ROOM + 56);
          expect(cy + ry).toBeLessThanOrEqual(height - 56);
          expect(cx - rx).toBeGreaterThanOrEqual(56);
          expect(cx + rx).toBeLessThanOrEqual(width - 56);
        },
      ),
    );
    const phone = ringLayout({ width: 412, height: 560 });
    expect(phone.rx).toBeCloseTo(phone.ry, -1);
    const desktop = ringLayout({ width: 1280, height: 500 });
    expect(desktop.rx).toBeGreaterThan(desktop.ry * 1.5);
    // A stage too small for the ellipse still gets one.
    expect(ringLayout({ width: 100, height: 100 }).ry).toBe(24);
  });

  it('starts at the top and goes round clockwise, one placed ring per player', () => {
    const size = { width: 400, height: 600 };
    const { cx, cy, rx, ry } = ringLayout(size);
    const state = pickAtOnce(4, size, START, source, 0);
    const places = state.fingers.map((finger) => [finger.x, finger.y]);
    const expected = [
      [cx, cy - ry],
      [cx + rx, cy],
      [cx, cy + ry],
      [cx - rx, cy],
    ];
    places.forEach(([x, y], index) => {
      expect(x).toBeCloseTo(expected[index][0]);
      expect(y).toBeCloseTo(expected[index][1]);
    });
    for (const [index, finger] of state.fingers.entries()) {
      expect(finger.id).toBe(`keyboard-${index}`);
      expect(finger.colour).toBe(index);
      expect(finger.lifted).toBe(false);
      expect(Object.keys(finger)).not.toContain('name');
    }
  });

  it('clamps the count to 2…10 and names the rings', () => {
    const size = { width: 100, height: 100 };
    expect(pickAtOnce(1, size, START, source, 0).fingers).toHaveLength(2);
    expect(pickAtOnce(40, size, START, source, 0).fingers).toHaveLength(10);
    const named = pickAtOnce(2, size, START, source, 0, ['Ana', 'Ben']);
    expect(named.fingers.map((finger) => finger.name)).toEqual(['Ana', 'Ben']);
  });
});

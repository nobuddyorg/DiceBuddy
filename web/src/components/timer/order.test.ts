import { describe, expect, it } from 'vitest';

import type { Finger, PickState } from '@/components/pick/machine';

import { clockwiseFrom, turnOrder } from './order';

/** Four seats round a table, as the screen shows them: top, right, bottom, left. */
const TOP = { x: 100, y: 0 };
const RIGHT = { x: 200, y: 100 };
const BOTTOM = { x: 100, y: 200 };
const LEFT = { x: 0, y: 100 };

function fingers(points: readonly { x: number; y: number }[]): Finger[] {
  return points.map((point, index) => ({
    id: `f${index}`,
    ...point,
    colour: index,
    virtual: true,
    lifted: false,
  }));
}

describe('clockwise round the table', () => {
  it('goes top, right, bottom, left on the screen', () => {
    expect(clockwiseFrom([TOP, BOTTOM, LEFT, RIGHT], 0)).toEqual([0, 3, 1, 2]);
  });

  it('starts at any seat and wraps round past the left', () => {
    expect(clockwiseFrom([TOP, BOTTOM, LEFT, RIGHT], 1)).toEqual([1, 2, 0, 3]);
    expect(clockwiseFrom([TOP, BOTTOM, LEFT, RIGHT], 2)).toEqual([2, 0, 3, 1]);
  });

  it('works off the centre of the points, wherever they lie', () => {
    const moved = [TOP, BOTTOM, LEFT, RIGHT].map(({ x, y }) => ({
      x: x + 900,
      y: y + 400,
    }));
    expect(clockwiseFrom(moved, 3)).toEqual([3, 1, 2, 0]);
  });

  it('puts the first point first, even with another in the same direction', () => {
    // Two on a line through the centre's right: both at angle 0 from it.
    const points = [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 10, y: 0 },
      { x: -40, y: 0 },
    ];
    expect(clockwiseFrom(points, 2)).toEqual([2, 0, 1, 3]);
  });

  it('keeps a single point', () => {
    expect(clockwiseFrom([TOP], 0)).toEqual([0]);
  });
});

describe('the order a pick hands to the timer', () => {
  const placed = fingers([TOP, BOTTOM, LEFT, RIGHT]);

  it('takes a drawn order as drawn', () => {
    const state: PickState = {
      phase: 'result',
      fingers: placed,
      since: 0,
      outcome: { mode: 'order', order: [2, 1, 0, 3] },
    };
    const order = turnOrder(state);
    expect(order).toEqual([2, 1, 0, 3]);
    // A copy: the timer may keep it.
    expect(order).not.toBe(state.outcome?.order);
  });

  it('seats the others clockwise after a drawn start player', () => {
    const state: PickState = {
      phase: 'result',
      fingers: placed,
      since: 0,
      outcome: { mode: 'start', order: [1, 0, 2, 3] },
    };
    expect(turnOrder(state)).toEqual([1, 2, 0, 3]);
  });

  it('has none for teams or before a result', () => {
    expect(
      turnOrder({
        phase: 'result',
        fingers: placed,
        since: 0,
        outcome: { mode: 'teams', order: [0, 1, 2, 3], teams: [0, 1, 0, 1] },
      }),
    ).toBeUndefined();
    expect(
      turnOrder({ phase: 'countdown', fingers: placed, since: 0 }),
    ).toBeUndefined();
    expect(
      turnOrder({
        phase: 'countdown',
        fingers: placed,
        since: 0,
        outcome: { mode: 'order', order: [0, 1, 2, 3] },
      }),
    ).toBeUndefined();
    expect(
      turnOrder({ phase: 'result', fingers: placed, since: 0 }),
    ).toBeUndefined();
  });
});

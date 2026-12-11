import { describe, expect, it } from 'vitest';

import {
  extent,
  linearScale,
  nearestIndex,
  niceTicks,
  seriesStyle,
} from './scale';

describe('chart scales', () => {
  it('maps linearly and handles a single value', () => {
    expect(linearScale([0, 10], [0, 100])(2.5)).toBe(25);
    expect(linearScale([0, 10], [100, 0])(10)).toBe(0);
    expect(linearScale([3, 3], [0, 100])(3)).toBe(50);
  });

  it('picks round ticks', () => {
    expect(niceTicks(0, 10, 5)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(niceTicks(-3.2, 7.9, 5)).toEqual([-2, 0, 2, 4, 6]);
    expect(niceTicks(0, 0.07, 4)).toEqual([0, 0.02, 0.04, 0.06]);
    expect(niceTicks(5, 5)).toEqual([5]);
    expect(niceTicks(0, Infinity)).toEqual([]);
  });

  it('stops for a range narrower than a number can tell apart', () => {
    // Two simulated deviations one rounding step apart (seed 549615 in the law of large numbers) froze the page.
    const [low, high] = [0.28888888888888886, 0.2888888888888889];
    const ticks = niceTicks(low, high, 5);
    expect(ticks.length).toBeGreaterThan(0);
    expect(ticks.length).toBeLessThanOrEqual(2);
    expect(new Set(ticks).size).toBe(ticks.length);
    expect(niceTicks(1e15, 1e15 + 0.25, 5).length).toBeLessThanOrEqual(2);
  });

  it('widens values a number cannot tell apart like a single value', () => {
    const [min, max] = extent([0.28888888888888886, 0.2888888888888889], [], 0);
    expect(max - min).toBeCloseTo(2, 9);
    expect(niceTicks(min, max, 5)).toEqual([-0.5, 0, 0.5, 1]);
  });

  it('pads the extent and includes required values', () => {
    expect(extent([2, 4], [0], 0)).toEqual([0, 4]);
    expect(extent([], [])).toEqual([0, 1]);
    expect(extent([3])).toEqual([1.9, 4.1]);
  });

  it('finds the nearest position and cycles styles', () => {
    expect(nearestIndex([0, 10, 20], 14)).toBe(1);
    expect(seriesStyle(7)).toEqual(seriesStyle(1));
  });
});

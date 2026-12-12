import { describe, expect, it } from 'vitest';

import {
  SERIES_STYLES,
  chartHeight,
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
    expect(linearScale([10, 20], [0, 100])(15)).toBe(50);
    expect(linearScale([-10, 10], [0, 100])(0)).toBe(50);
  });

  it('picks round ticks', () => {
    expect(niceTicks(0, 10, 5)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(niceTicks(-3.2, 7.9, 5)).toEqual([-2, 0, 2, 4, 6]);
    expect(niceTicks(0, 0.07, 4)).toEqual([0, 0.02, 0.04, 0.06]);
    expect(niceTicks(5, 5)).toEqual([5]);
    expect(niceTicks(0, Infinity)).toEqual([]);
  });

  it('steps by 1, 2, 5 or 10 times a power of ten', () => {
    expect(niceTicks(0, 5, 5)).toEqual([0, 1, 2, 3, 4, 5]);
    // A rough step of exactly 1.5, 3 and 7 rounds up to the next nice one.
    expect(niceTicks(0, 7.5, 5)).toEqual([0, 2, 4, 6]);
    expect(niceTicks(0, 15, 5)).toEqual([0, 5, 10, 15]);
    expect(niceTicks(0, 20, 5)).toEqual([0, 5, 10, 15, 20]);
    expect(niceTicks(0, 35, 5)).toEqual([0, 10, 20, 30]);
    expect(niceTicks(0, 40, 5)).toEqual([0, 10, 20, 30, 40]);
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

  it('falls back to the low end when no round value lies in the range', () => {
    // One tick asked for: the step rounds up to 1, wider than the range.
    expect(niceTicks(0.1, 0.9, 1)).toEqual([0.1]);
  });

  it('widens values a number cannot tell apart like a single value', () => {
    expect(extent([0], [], 0)).toEqual([-1, 1]);
    const [low, high] = extent(
      [-0.28888888888888886, -0.2888888888888889],
      [],
      0,
    );
    expect(high - low).toBeCloseTo(2, 9);
    const [min, max] = extent([0.28888888888888886, 0.2888888888888889], [], 0);
    expect(max - min).toBeCloseTo(2, 9);
    expect(niceTicks(min, max, 5)).toEqual([-0.5, 0, 0.5, 1]);
  });

  it('pads the extent and includes required values', () => {
    expect(extent([2, 4], [0], 0)).toEqual([0, 4]);
    expect(extent([], [])).toEqual([0, 1]);
    expect(extent([3])).toEqual([1.9, 4.1]);
    expect(extent([1, Number.NaN, 3, Infinity], [], 0)).toEqual([1, 3]);
  });

  it('finds the nearest position and cycles styles', () => {
    expect(nearestIndex([0, 10, 20], 14)).toBe(1);
    expect(nearestIndex([0, 10, 20], 5)).toBe(0);
    expect(seriesStyle(0)).toBe(SERIES_STYLES[0]);
    expect(seriesStyle(1).marker).toBe('square');
    expect(seriesStyle(7)).toEqual(seriesStyle(1));
  });

  it('makes a chart half as tall as wide, within its bounds', () => {
    expect(chartHeight(400, 180, 240)).toBe(200);
    expect(chartHeight(401, 180, 240)).toBe(201);
    expect(chartHeight(300, 180, 240)).toBe(180);
    expect(chartHeight(700, 180, 240)).toBe(240);
    expect(chartHeight(361, 180, 240)).toBe(181);
    expect(chartHeight(479, 180, 240)).toBe(240);
  });
});

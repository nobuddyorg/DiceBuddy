import { describe, expect, it } from 'vitest';

import {
  clatterPlan,
  impactPlan,
  impactVibration,
  vibrationPattern,
} from './sound';

describe('roll feedback', () => {
  it('plans two or three clicks per die, in time order, for at most six dice', () => {
    const plan = clatterPlan(10, () => 0.5);
    expect(plan.length).toBeGreaterThanOrEqual(12);
    expect(plan.length).toBeLessThanOrEqual(18);
    expect(plan.map((click) => click.time)).toEqual(
      [...plan.map((click) => click.time)].sort((a, b) => a - b),
    );
  });

  it('buzzes once per die, at most four times', () => {
    expect(vibrationPattern(1)).toEqual([25]);
    expect(vibrationPattern(3)).toEqual([25, 40, 15, 40, 15]);
    expect(vibrationPattern(9)).toHaveLength(7);
  });

  it('clicks with the 3D dice as they touch down, merging hits too close to tell apart', () => {
    const plan = impactPlan(
      [
        { time: 0.3, strength: 1 },
        { time: 0.305, strength: 1 },
        { time: 0.55, strength: 0.4 },
        { time: 0.1, strength: 0.2 },
      ],
      () => 0.5,
    );
    expect(plan.map((click) => click.time)).toEqual([0.1, 0.3, 0.55]);
    expect(plan[1].gain).toBeCloseTo(0.55, 9);
    expect(plan[0].gain).toBeLessThan(plan[2].gain);
  });

  it('keeps at most the 18 hardest touch-downs', () => {
    const hits = Array.from({ length: 40 }, (_, i) => ({
      time: i * 0.02,
      strength: (i % 10) / 10,
    }));
    const plan = impactPlan(hits, () => 0);
    expect(plan).toHaveLength(18);
    expect(Math.min(...plan.map((click) => click.gain))).toBeGreaterThan(0.2);
  });

  it('buzzes on the hard touch-downs, from the first one, at most four times', () => {
    expect(
      impactVibration([
        { time: 0.3, strength: 1 },
        { time: 0.32, strength: 1 },
        { time: 0.5, strength: 0.6 },
        { time: 0.6, strength: 0.1 },
      ]),
    ).toEqual({ delay: 300, pattern: [22, 178, 12] });
    expect(impactVibration([{ time: 0.3, strength: 0.1 }])).toEqual({
      delay: 0,
      pattern: [],
    });
    const many = Array.from({ length: 10 }, (_, i) => ({
      time: i * 0.1,
      strength: 1,
    }));
    expect(impactVibration(many).pattern).toHaveLength(7);
  });
});

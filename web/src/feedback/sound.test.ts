import { describe, expect, it } from 'vitest';

import { clatterPlan, vibrationPattern } from './sound';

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
});

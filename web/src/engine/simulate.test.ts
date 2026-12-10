import { describe, expect, it } from 'vitest';

import { standardDie } from './dice';
import { numericSumDistribution } from './distribution';
import { seededSource } from './random';
import { deviation, emptyTally, simulate } from './simulate';

const pool = { entries: [{ die: standardDie(6), count: 2 }] };
const distribution = numericSumDistribution(pool);

describe('simulation', () => {
  it('tallies simulated totals and replays from a seed', () => {
    const a = simulate(
      emptyTally(distribution),
      pool,
      distribution,
      seededSource(3),
      500,
    );
    const b = simulate(
      emptyTally(distribution),
      pool,
      distribution,
      seededSource(3),
      500,
    );
    expect(a).toEqual(b);
    expect(a.rolls).toBe(500);
    expect(a.counts.reduce((x, y) => x + y, 0)).toBe(500);
  });

  it('shows the deviation shrinking (law of large numbers)', () => {
    const source = seededSource(11);
    const few = simulate(
      emptyTally(distribution),
      pool,
      distribution,
      source,
      50,
    );
    const many = simulate(few, pool, distribution, source, 9950);
    expect(deviation(emptyTally(distribution), distribution)).toBe(1);
    expect(deviation(many, distribution)).toBeLessThan(
      deviation(few, distribution),
    );
    expect(deviation(many, distribution)).toBeLessThan(0.03);
  });

  it('ignores totals outside the distribution', () => {
    const narrow = { min: 2, probabilities: [1] };
    expect(
      simulate(emptyTally(narrow), pool, narrow, seededSource(1), 20).counts[0],
    ).toBeLessThan(20);
  });
});

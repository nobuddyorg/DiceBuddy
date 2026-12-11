import { describe, expect, it } from 'vitest';

import { standardDie } from './dice';
import { numericSumDistribution } from './distribution';
import { rollPool, seededSource, totalOf } from './random';
import { deviation, emptyTally, simulate } from './simulate';

const pool = { entries: [{ die: standardDie(6), count: 2 }] };
const distribution = numericSumDistribution(pool);

describe('simulation', () => {
  it('tallies the totals with the modifier, in the shifted distribution', () => {
    const plusThree = { ...pool, modifier: 3 };
    const shifted = numericSumDistribution(plusThree);
    const tally = simulate(
      emptyTally(shifted),
      plusThree,
      shifted,
      seededSource(5),
      200,
    );
    // Every simulated total lands in a bin: none falls outside 5..15.
    expect(tally.counts.reduce((x, y) => x + y, 0)).toBe(200);
    expect(tally).toEqual(
      simulate(
        emptyTally(distribution),
        pool,
        distribution,
        seededSource(5),
        200,
      ),
    );
  });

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

  it('counts only the totals inside the distribution, above and below', () => {
    const sevens = { min: 7, probabilities: [1] };
    const source = seededSource(5);
    const expected = Array.from({ length: 200 }, () =>
      totalOf(rollPool(pool, source)),
    ).filter((total) => total === 7).length;
    const tally = simulate(
      emptyTally(sevens),
      pool,
      sevens,
      seededSource(5),
      200,
    );
    expect(expected).toBeGreaterThan(0);
    expect(Object.keys(tally.counts)).toEqual(['0']);
    expect(tally.counts).toEqual([expected]);
  });
});

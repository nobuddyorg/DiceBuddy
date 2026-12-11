import { describe, expect, it, vi } from 'vitest';

import { formatPool } from './notation';
import { candidatePools, closestPools, sumProbability } from './reverse';
import { numericSumDistribution } from './distribution';
import { standardDie } from './dice';

describe('reverse calculator', () => {
  it('searches one- and two-kind pools of up to 10 standard dice', () => {
    const pools = candidatePools();
    expect(pools).toHaveLength(6 * 10 + 15 * 45);
    expect(
      pools.every(
        (pool) => pool.entries.reduce((sum, e) => sum + e.count, 0) <= 10,
      ),
    ).toBe(true);
  });

  it('finds 2d6 for "sum exactly 2" near 1 in 36', () => {
    const [best] = closestPools({ comparison: 'exactly', value: 2 }, 1 / 36, 3);
    expect(best.probability).toBeCloseTo(1 / 36);
    expect(formatPool(best.pool)).toBe('2d6');
  });

  it('ranks by closeness to the target', () => {
    const list = closestPools({ comparison: 'atLeast', value: 15 }, 0.5);
    expect(list).toHaveLength(10);
    const gaps = list.map((candidate) => Math.abs(candidate.probability - 0.5));
    expect([...gaps].sort((a, b) => a - b)).toEqual(gaps);
  });

  it('evaluates each comparison', () => {
    const distribution = numericSumDistribution({
      entries: [{ die: standardDie(6), count: 1 }],
    });
    expect(
      sumProbability(distribution, { comparison: 'exactly', value: 3 }),
    ).toBeCloseTo(1 / 6);
    expect(
      sumProbability(distribution, { comparison: 'atLeast', value: 5 }),
    ).toBeCloseTo(2 / 6);
    expect(
      sumProbability(distribution, { comparison: 'atMost', value: 2 }),
    ).toBeCloseTo(2 / 6);
  });
});

describe('reverse calculator details', () => {
  it('pairs every two kinds of dice', () => {
    const notations = candidatePools().map(formatPool);
    expect(notations).toContain('1d4+1d6');
    expect(notations).toContain('9d12+1d20');
    expect(notations).not.toContain('');
  });

  it('counts the dice of each candidate and prefers fewer on a tie', async () => {
    // A fresh module, so the candidates (worked out once and kept) are counted within this test.
    vi.resetModules();
    const { closestPools } = await import('./reverse');
    // No pool rolls exactly 0, so every candidate is equally close: the fewest dice come first.
    const list = closestPools({ comparison: 'exactly', value: 0 }, 0, 7);
    expect(list.map((candidate) => candidate.dice)).toEqual([
      1, 1, 1, 1, 1, 1, 2,
    ]);
    const [best] = closestPools({ comparison: 'exactly', value: 2 }, 1 / 36, 1);
    expect(best.dice).toBe(2);
  });
});

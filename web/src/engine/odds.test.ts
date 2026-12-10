import { describe, expect, it } from 'vitest';

import { customDie, standardDie } from './dice';
import { numericSumDistribution } from './distribution';
import { oneIn, rarity, rollOdds, tailProbability, totalOdds } from './odds';

const twoD6 = { entries: [{ die: standardDie(6), count: 2 }] };

describe('odds of a rolled result', () => {
  it('gives exactly, this or more, this or less', () => {
    const odds = rollOdds(twoD6, [4, 5]);
    expect(odds.kind).toBe('sum');
    if (odds.kind !== 'sum') return;
    expect(odds.total.value).toBe(9);
    expect(odds.total.exactly).toBeCloseTo(4 / 36);
    expect(odds.total.atLeast).toBeCloseTo(10 / 36);
    expect(odds.total.atMost).toBeCloseTo(30 / 36);
  });

  it('gives each symbol count its odds', () => {
    const pool = { entries: [{ die: customDie(['★', '☐', '☐']), count: 2 }] };
    const odds = rollOdds(pool, ['★', '★']);
    expect(odds).toEqual({
      kind: 'symbols',
      symbols: [
        {
          label: '★',
          value: 2,
          exactly: expect.closeTo(1 / 9, 9) as number,
          atLeast: expect.closeTo(1 / 9, 9) as number,
          atMost: 1,
        },
        {
          label: '☐',
          value: 0,
          exactly: expect.closeTo(1 / 9, 9) as number,
          atLeast: 1,
          atMost: expect.closeTo(1 / 9, 9) as number,
        },
      ],
    });
  });

  it('calls out rare results by their tail', () => {
    const distribution = numericSumDistribution(twoD6);
    expect(rarity(totalOdds(distribution, 12))).toEqual({
      rare: true,
      probability: expect.closeTo(1 / 36, 9) as number,
      direction: 'high',
    });
    expect(rarity(totalOdds(distribution, 2))).toMatchObject({
      rare: true,
      direction: 'low',
    });
    expect(rarity(totalOdds(distribution, 7)).rare).toBe(false);
    expect(tailProbability(totalOdds(distribution, 11))).toBeCloseTo(3 / 36);
  });

  it('rounds "1 in N" to readable numbers', () => {
    expect(oneIn(1 / 36)).toBe(36);
    expect(oneIn(0.3)).toBe(3.3);
    expect(oneIn(1 / 4567)).toBe(4600);
    expect(oneIn(1 / 123456)).toBe(120000);
    expect(oneIn(0)).toBe(Infinity);
  });
});

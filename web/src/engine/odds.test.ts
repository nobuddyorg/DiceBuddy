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

  it('takes away the faces of dice taken away for the total', () => {
    const odds = rollOdds(
      {
        entries: [
          { die: standardDie(20), count: 1 },
          { die: standardDie(4), count: 1, negative: true },
        ],
        modifier: -1,
      },
      [2, 4],
    );
    // 2 − 4 − 1 = −3: the d20 less the d4 is −2 for 1 − 3 and 2 − 4, of 80 pairs; −3 only for 1 − 4.
    expect(odds).toEqual({
      kind: 'sum',
      total: {
        value: -3,
        exactly: expect.closeTo(2 / 80, 12) as number,
        atLeast: expect.closeTo(1 - 1 / 80, 12) as number,
        atMost: expect.closeTo(3 / 80, 12) as number,
      },
    });
  });

  it('adds the modifier to the faces for the total', () => {
    const odds = rollOdds({ ...twoD6, modifier: 1 }, [4, 5]);
    expect(odds).toEqual({
      kind: 'sum',
      total: {
        value: 10,
        exactly: expect.closeTo(4 / 36, 12) as number,
        atLeast: expect.closeTo(10 / 36, 12) as number,
        atMost: expect.closeTo(30 / 36, 12) as number,
      },
    });
  });

  it('gives a single die only the symbol it shows', () => {
    const pool = (count: number) => ({
      entries: [{ die: customDie(['Yes', 'No', 'No', 7]), count }],
    });
    const labels = (count: number, faces: (string | number)[]) => {
      const odds = rollOdds(pool(count), faces);
      return odds.kind === 'symbols' && odds.symbols.map((s) => s.label);
    };
    expect(rollOdds(pool(1), ['No'])).toEqual({
      kind: 'symbols',
      symbols: [
        { label: 'No', value: 1, exactly: 0.5, atLeast: 0.5, atMost: 1 },
      ],
    });
    // A number on a die with symbols: how often each symbol came up is all there is to say.
    expect(labels(1, [7])).toEqual(['Yes', 'No']);
    expect(labels(2, ['No', 'No'])).toEqual(['Yes', 'No']);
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

describe('rarity details', () => {
  const d20 = numericSumDistribution({
    entries: [{ die: standardDie(20), count: 1 }],
  });
  const twoD6 = numericSumDistribution({
    entries: [{ die: standardDie(6), count: 2 }],
  });

  it('rounds "1 in N" to whole numbers from 10 to 1000', () => {
    expect(oneIn(1 / 123.4)).toBe(123);
    expect(oneIn(1 / 999.4)).toBe(999);
    expect(oneIn(1 / 1234)).toBe(1200);
  });

  it('counts a tail of exactly 5 % as rare, and calls the middle high', () => {
    expect(rarity(totalOdds(d20, 1))).toEqual({
      rare: true,
      probability: 0.05,
      direction: 'low',
    });
    expect(rarity(totalOdds(twoD6, 7)).direction).toBe('high');
  });
});

import { describe, expect, it } from 'vitest';

import { customDie, standardDie } from '@/engine/dice';

import { answer, defaultSumValue, distributionRange } from './calculator';

const pool = { entries: [{ die: standardDie(6), count: 3 }] };

describe('calculator', () => {
  it('answers sum questions', () => {
    const result = answer(pool, {
      kind: 'sum',
      comparison: 'atLeast',
      value: 15,
    });
    if (result.kind !== 'answer') throw new Error('expected an answer');
    expect(result.probability).toBeCloseTo(20 / 216);
    expect(result.inRange(15)).toBe(true);
    expect(result.inRange(14)).toBe(false);
    expect(result.summary.mean).toBeCloseTo(10.5);
    const exactly = answer(pool, {
      kind: 'sum',
      comparison: 'exactly',
      value: 10,
    });
    expect(
      exactly.kind === 'answer' && exactly.inRange(10) && !exactly.inRange(11),
    ).toBe(true);
    const atMost = answer(pool, {
      kind: 'sum',
      comparison: 'atMost',
      value: 4,
    });
    expect(atMost.kind === 'answer' && atMost.probability).toBeCloseTo(4 / 216);
    expect(atMost.kind === 'answer' && atMost.inRange(3)).toBe(true);
  });

  it('answers count questions: at least two sixes in 3d6', () => {
    const result = answer(pool, {
      kind: 'count',
      atLeast: 2,
      condition: { kind: 'equals', value: 6 },
    });
    if (result.kind !== 'answer') throw new Error('expected an answer');
    expect(result.probability).toBeCloseTo(16 / 216);
    expect(result.inRange(3)).toBe(true);
    expect(distributionRange(result.distribution)).toEqual([0, 3]);
  });

  it('refuses sums of symbol pools but counts their symbols', () => {
    const symbols = { entries: [{ die: customDie(['★', '☐']), count: 2 }] };
    expect(
      answer(symbols, { kind: 'sum', comparison: 'exactly', value: 1 }),
    ).toEqual({ kind: 'symbols' });
    expect(
      answer(symbols, {
        kind: 'count',
        atLeast: 1,
        condition: { kind: 'symbol', label: '★' },
      }),
    ).toMatchObject({ probability: 0.75 });
    expect(defaultSumValue(symbols)).toBe(0);
    expect(defaultSumValue(pool)).toBe(10);
  });
});

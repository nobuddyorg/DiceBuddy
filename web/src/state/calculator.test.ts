import { describe, expect, it } from 'vitest';

import { customDie, standardDie } from '@/engine/dice';

import {
  answer,
  chartBars,
  defaultSumValue,
  distributionRange,
} from './calculator';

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

  it('draws a wide pool in ranges, with the asked part of each range marked', () => {
    const bigSet = {
      entries: [
        { die: standardDie(6), count: 5 },
        { die: standardDie(100), count: 22 },
        { die: standardDie(20), count: 20 },
      ],
    };
    const reply = answer(bigSet, {
      kind: 'sum',
      comparison: 'atLeast',
      value: 1325,
    });
    if (reply.kind !== 'answer') throw new Error('expected an answer');
    const bars = chartBars(reply);
    expect(bars).toHaveLength(23);
    expect(bars.reduce((sum, bar) => sum + bar.probability, 0)).toBeCloseTo(
      1,
      9,
    );
    expect(bars.reduce((sum, bar) => sum + bar.inRange, 0)).toBeCloseTo(
      reply.probability,
      9,
    );
    const cut = bars.find((bar) => bar.bin.from === 1300);
    expect(cut?.inRange).toBeGreaterThan(0);
    expect(cut?.inRange).toBeLessThan(cut?.probability ?? 0);
    expect(bars[0].inRange).toBe(0);
    expect(bars.at(-1)?.inRange).toBeCloseTo(bars.at(-1)?.probability ?? 0, 12);
    // Asked twice, the distribution and its summary are worked out once.
    const again = answer(bigSet, {
      kind: 'sum',
      comparison: 'exactly',
      value: 1,
    });
    expect(again.kind === 'answer' && again.distribution).toBe(
      reply.distribution,
    );
    expect(again.kind === 'answer' && again.summary).toBe(reply.summary);
    expect(defaultSumValue(bigSet)).toBe(reply.summary.median);
  });

  it('keeps a bar per total for small pools', () => {
    const reply = answer(pool, {
      kind: 'sum',
      comparison: 'exactly',
      value: 10,
    });
    if (reply.kind !== 'answer') throw new Error('expected an answer');
    const bars = chartBars(reply);
    expect(bars.map((bar) => bar.bin.from)).toEqual(
      Array.from({ length: 16 }, (_, i) => i + 3),
    );
    expect(
      bars.filter((bar) => bar.inRange > 0).map((bar) => bar.bin.from),
    ).toEqual([10]);
  });
});

describe('calculator ranges', () => {
  /** Which totals from 8 to 12 a question's range takes in. */
  function inRange(question: Parameters<typeof answer>[1]) {
    const result = answer(pool, question);
    if (result.kind !== 'answer') throw new Error('expected an answer');
    return [8, 9, 10, 11, 12].filter((x) => result.inRange(x));
  }

  it('takes in exactly the asked totals, the bound included', () => {
    expect(inRange({ kind: 'sum', comparison: 'exactly', value: 10 })).toEqual([
      10,
    ]);
    expect(inRange({ kind: 'sum', comparison: 'atLeast', value: 10 })).toEqual([
      10, 11, 12,
    ]);
    expect(inRange({ kind: 'sum', comparison: 'atMost', value: 10 })).toEqual([
      8, 9, 10,
    ]);
    expect(
      inRange({
        kind: 'count',
        atLeast: 10,
        condition: { kind: 'atLeast', value: 1 },
      }),
    ).toEqual([10, 11, 12]);
  });
});

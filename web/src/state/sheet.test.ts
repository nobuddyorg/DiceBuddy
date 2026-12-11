import { describe, expect, it } from 'vitest';

import { standardDie } from '@/engine/dice';
import { numericSumDistribution } from '@/engine/distribution';
import { MAX_SHEET_POOLS } from '@/storage/schema';

import { addToSheet, sheetHasRoom, sheetRows } from './sheet';

const sum = (...entries: [sides: number, count: number][]) =>
  numericSumDistribution({
    entries: entries.map(([sides, count]) => ({
      die: standardDie(sides),
      count,
    })),
  });

describe('sheet rows', () => {
  it('gives 2d6 a row per total with exactly, at least and at most', () => {
    const rows = sheetRows(sum([6, 2]));
    expect(rows.map((row) => row.bin.from)).toEqual([
      2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);
    const seven = rows[5];
    expect(seven.bin).toEqual({ from: 7, to: 7 });
    expect(seven.exactly).toBeCloseTo(6 / 36, 12);
    expect(seven.atLeast).toBeCloseTo(21 / 36, 12);
    expect(seven.atMost).toBeCloseTo(21 / 36, 12);
    expect(rows[0]).toMatchObject({ atLeast: 1 });
    expect(rows[0].exactly).toBeCloseTo(1 / 36, 12);
    expect(rows[0].atMost).toBeCloseTo(1 / 36, 12);
    expect(rows[10].atLeast).toBeCloseTo(1 / 36, 12);
    expect(rows[10]).toMatchObject({ atMost: 1 });
  });

  it('gives a wide pool ranges: at least from the first total, at most up to the last', () => {
    const distribution = sum([6, 5], [100, 22], [20, 20]);
    const rows = sheetRows(distribution);
    expect(rows.length).toBeLessThanOrEqual(26);
    const middle = rows.find((row) => row.bin.from === 1300);
    expect(middle?.bin).toEqual({ from: 1300, to: 1349 });
    let inRange = 0;
    for (let x = 1300; x <= 1349; x++)
      inRange += distribution.probabilities[x - distribution.min];
    expect(middle?.exactly).toBeCloseTo(inRange, 12);
    expect((middle?.atLeast ?? 0) + (middle?.atMost ?? 0)).toBeCloseTo(
      1 + inRange,
      12,
    );
    expect(rows[0].bin.tail).toBe('low');
    expect(rows.at(-1)?.bin.tail).toBe('high');
    expect(rows.reduce((total, row) => total + row.exactly, 0)).toBeCloseTo(
      1,
      12,
    );
  });
});

describe('the sheet', () => {
  it('adds pools at the end, none twice', () => {
    expect(addToSheet(['2d6'], ['3d6', '2d6', '1d20', '3d6'])).toEqual([
      '2d6',
      '3d6',
      '1d20',
    ]);
    expect(addToSheet([], [])).toEqual([]);
  });

  it('stops at the cap', () => {
    const full = Array.from(
      { length: MAX_SHEET_POOLS },
      (_, i) => `${i + 1}d6`,
    );
    expect(addToSheet(full.slice(1), ['1d20', '1d4'])).toEqual([
      ...full.slice(1),
      '1d20',
    ]);
    expect(sheetHasRoom(full.slice(1))).toBe(true);
    expect(sheetHasRoom(full)).toBe(false);
  });
});

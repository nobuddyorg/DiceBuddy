import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  boardBin,
  boardModel,
  pegPath,
  slotPosition,
  totalVariation,
} from './board';
import { customDie, standardDie } from './dice';
import { maxValue, numericSumDistribution } from './distribution';
import { rollPool, seededSource, totalOf } from './random';

const sum = (...entries: [sides: number, count: number][]) =>
  numericSumDistribution({
    entries: entries.map(([sides, count]) => ({
      die: standardDie(sides),
      count,
    })),
  });

describe('board model', () => {
  it('gives 2d6 a slot per total and ten peg rows', () => {
    const model = boardModel(sum([6, 2]));
    expect(model.bins.map((bin) => bin.from)).toEqual([
      2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);
    expect(model.rows).toBe(10);
    expect(model.probabilities[5]).toBeCloseTo(6 / 36, 12);
    expect(boardBin(model, 2)).toBe(0);
    expect(boardBin(model, 7)).toBe(5);
    expect(boardBin(model, 12)).toBe(10);
    expect(boardBin(model, 1)).toBe(-1);
    expect(boardBin(model, 13)).toBe(-1);
  });

  it('bins 20d20 into a readable number of slots that hold every total', () => {
    const distribution = sum([20, 20]);
    const model = boardModel(distribution);
    expect(model.bins.length).toBeGreaterThan(10);
    expect(model.bins.length).toBeLessThanOrEqual(26);
    for (let total = 20; total <= maxValue(distribution); total++) {
      const bin = model.bins[boardBin(model, total)];
      expect(total).toBeGreaterThanOrEqual(bin.from);
      expect(total).toBeLessThanOrEqual(bin.to);
    }
    expect(model.probabilities.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
  });

  it('puts every rolled total of any pool into the bin that holds it', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.tuple(
            fc.constantFrom(2, 4, 6, 8, 10, 12, 20, 100),
            fc.integer({ min: 1, max: 12 }),
          ),
          { minLength: 1, maxLength: 3 },
        ),
        fc.nat(),
        (entries, seed) => {
          const pool = {
            entries: entries.map(([sides, count]) => ({
              die: standardDie(sides),
              count,
            })),
          };
          const model = boardModel(numericSumDistribution(pool));
          const source = seededSource(seed);
          for (let roll = 0; roll < 20; roll++) {
            const total = totalOf(rollPool(pool, source));
            const bin = model.bins[boardBin(model, total)];
            expect(bin).toBeDefined();
            expect(total >= bin.from && total <= bin.to).toBe(true);
          }
        },
      ),
      { numRuns: 60 },
    );
  });

  it('leaves totals that cannot come up without a slot', () => {
    // 2d[1,10]: 2, 11 and 20 only.
    const die = customDie([1, 10]);
    const model = boardModel(
      numericSumDistribution({ entries: [{ die, count: 2 }] }),
    );
    expect(model.bins.map((bin) => bin.from)).toEqual([2, 11, 20]);
    expect(boardBin(model, 5)).toBe(-1);
    expect(model.rows).toBe(2);
  });
});

describe('peg path', () => {
  it('ends in the bin it was given, one bounce per row, from any random numbers', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 45 }).chain((rows) =>
          fc.record({
            rows: fc.constant(rows),
            bin: fc.integer({ min: 0, max: rows }),
            draws: fc.array(
              fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
              { minLength: rows, maxLength: rows },
            ),
          }),
        ),
        ({ rows, bin, draws }) => {
          let next = 0;
          const path = pegPath(bin, rows, () => draws[next++]);
          expect(path).toHaveLength(rows + 1);
          expect(path[0]).toBe(0);
          expect(path[rows]).toBe(bin);
          for (let row = 1; row <= rows; row++)
            expect([0, 1]).toContain(path[row] - path[row - 1]);
          // And it lands in the middle of its slot.
          expect(slotPosition(rows, rows, path[rows])).toBe(bin + 0.5);
        },
      ),
    );
  });

  it('starts above the middle of the board', () => {
    expect(slotPosition(10, 0, 0)).toBe(5.5);
    expect(slotPosition(0, 0, 0)).toBe(0.5);
  });

  it('spreads the right bounces over the rows', () => {
    const source = seededSource(7);
    const random = () => source.nextUint32() / 2 ** 32;
    const firstRight = new Array<number>(10).fill(0);
    for (let run = 0; run < 2000; run++) {
      const path = pegPath(1, 10, random);
      firstRight[path.findIndex((rights) => rights === 1) - 1]++;
    }
    // One right bounce among ten rows: each row about a tenth of the time.
    for (const count of firstRight) {
      expect(count).toBeGreaterThan(120);
      expect(count).toBeLessThan(280);
    }
  });

  it('refuses a bin that is not one of the slots', () => {
    expect(() => pegPath(11, 10, Math.random)).toThrow(RangeError);
    expect(() => pegPath(-1, 10, Math.random)).toThrow(RangeError);
    expect(() => pegPath(1.5, 10, Math.random)).toThrow(RangeError);
  });
});

describe('total variation distance', () => {
  it('is half the summed gaps between shares and chances', () => {
    expect(totalVariation([1, 1], [0.5, 0.5])).toBe(0);
    expect(totalVariation([1, 0], [0.5, 0.5])).toBe(0.5);
    expect(totalVariation([3, 1], [0.25, 0.75])).toBe(0.5);
    expect(totalVariation([0, 4], [1, 0])).toBe(1);
    // 2d6 after 36 rolls with every total once: 1/36 each against (1..6..1)/36.
    const twoD6 = boardModel(sum([6, 2])).probabilities;
    const flat = new Array<number>(11).fill(1);
    // Σ|1/11 − p|/2 over 2d6, worked out by hand: (|36−11·1|·2 + |36−11·2|·2 + … + |36−11·6|) / (2·396).
    const byHand = (2 * (25 + 14 + 3 + 8 + 19) + 30) / (2 * 396);
    expect(totalVariation(flat, twoD6)).toBeCloseTo(byHand, 12);
  });

  it('has nothing to say before the first roll', () => {
    expect(totalVariation([0, 0], [0.5, 0.5])).toBeNaN();
    // Bins past the last count were never hit.
    expect(totalVariation([2], [0.5, 0.5])).toBe(0.5);
    expect(totalVariation([1], [1, 0])).toBe(0);
  });
});

describe('the board, in detail', () => {
  it('looks up totals of dice with negative faces', () => {
    const model = boardModel(
      numericSumDistribution({
        entries: [{ die: customDie([-3, -2, -1]), count: 1 }],
      }),
    );
    expect(model.min).toBe(-3);
    expect(boardBin(model, -2)).toBe(1);
    expect(boardBin(model, 0)).toBe(-1);
  });

  it('names the problem with a bin off the board', () => {
    expect(() => pegPath(5, 3, () => 0)).toThrow(
      'the bin must be one of the rows + 1 slots',
    );
  });
});

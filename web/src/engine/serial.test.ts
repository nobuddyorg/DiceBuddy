import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { chiSquareCdf } from './chiSquare';
import { seededSource, uniformInt } from './random';
import {
  repeatMinimumRolls,
  repeats,
  transitionMinimumRolls,
  transitions,
} from './serial';

/** Every distinct order of a multiset of face indices. */
function orders(counts: readonly number[]): number[][] {
  const n = counts.reduce((sum, c) => sum + c, 0);
  const left = [...counts];
  const result: number[][] = [];
  const current: number[] = [];
  const walk = () => {
    if (current.length === n) {
      result.push([...current]);
      return;
    }
    left.forEach((c, face) => {
      if (c === 0) return;
      left[face]--;
      current.push(face);
      walk();
      current.pop();
      left[face]++;
    });
  };
  walk();
  return result;
}

function repeatCount(sequence: readonly number[]): number {
  return sequence.filter((face, i) => i > 0 && face === sequence[i - 1]).length;
}

function fairRolls(seed: number, n: number, faces: number): number[] {
  const source = seededSource(seed);
  return Array.from({ length: n }, () => uniformInt(source, faces));
}

describe('minimum rolls', () => {
  it('asks for five expected repeats, and five expected pairs per cell', () => {
    expect(repeatMinimumRolls(6)).toBe(31);
    expect(repeatMinimumRolls(20)).toBe(101);
    expect(transitionMinimumRolls(6)).toBe(181);
    expect(transitionMinimumRolls(2)).toBe(21);
  });
});

describe('repeat test', () => {
  it('works AABB out by hand', () => {
    // The six orders of AABB repeat 2, 0, 1, 1, 0, 2 times: mean 1, variance 2/3.
    const result = repeats([0, 0, 1, 1], 2)!;
    expect(result.pairs).toBe(3);
    expect(result.observed).toBe(2);
    expect(result.expected).toBeCloseTo(1, 12);
    expect(result.sd).toBeCloseTo(Math.sqrt(2 / 3), 12);
    expect(result.z).toBeCloseTo(1 / Math.sqrt(2 / 3), 12);
  });

  it('has the exact mean and variance of every order of the same rolls', () => {
    fc.assert(
      fc.property(
        // At most nine rolls in three faces: 1 680 orders, every one of them walked.
        fc.array(fc.integer({ min: 0, max: 3 }), {
          minLength: 2,
          maxLength: 3,
        }),
        fc.nat(),
        (counts, pick) => {
          fc.pre(counts.reduce((s, c) => s + c, 0) >= 4);
          const all = orders(counts);
          const values = all.map(repeatCount);
          const mean = values.reduce((s, v) => s + v, 0) / values.length;
          const variance =
            values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
          const sequence = all[pick % all.length];
          const result = repeats(sequence, counts.length);
          if (variance < 1e-12) {
            expect(result).toBeUndefined();
            return;
          }
          expect(result!.observed).toBe(repeatCount(sequence));
          expect(result!.pairs).toBe(sequence.length - 1);
          expect(result!.expected).toBeCloseTo(mean, 10);
          expect(result!.sd).toBeCloseTo(Math.sqrt(variance), 10);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('gives the two-sided normal p-value of z', () => {
    // AABB: z = √1.5 ≈ 1.2247, and P(|Z| ≥ 1.2247) ≈ 0.22067.
    expect(repeats([0, 0, 1, 1], 2)!.pValue).toBeCloseTo(0.220671, 5);
    // ABAB: none of the expected one repeat, the same distance below.
    const below = repeats([0, 1, 0, 1], 2)!;
    expect(below.z).toBeCloseTo(-1 / Math.sqrt(2 / 3), 12);
    expect(below.pValue).toBeCloseTo(0.220671, 5);
  });

  it('flags a die that slides, and results that never repeat', () => {
    // Every face three times in a row: far more repeats than any shuffle of the same rolls.
    const sliding = Array.from({ length: 60 }, (_, i) => Math.floor(i / 3) % 6);
    const slid = repeats(sliding, 6)!;
    expect(slid.observed).toBe(40);
    expect(slid.z).toBeGreaterThan(5);
    expect(slid.pValue).toBeLessThan(1e-6);
    // 1, 2, …, 6 over and over: equal counts, but never the same face twice.
    const cycling = Array.from({ length: 120 }, (_, i) => i % 6);
    const cycled = repeats(cycling, 6)!;
    expect(cycled.observed).toBe(0);
    expect(cycled.z).toBeLessThan(-3);
    expect(cycled.pValue).toBeLessThan(0.01);
  });

  it('does not mistake a biased die for one that repeats', () => {
    // Half the rolls a six, in an order that repeats exactly as often as shuffling would.
    const rolls = fairRolls(7, 600, 10).map((v) => (v < 5 ? 5 : v - 5));
    const result = repeats(rolls, 6)!;
    expect(result.expected).toBeGreaterThan(599 / 6 + 30);
    expect(result.pValue).toBeGreaterThan(0.05);
  });

  it('keeps its 5 % on fair dice', () => {
    let alarms = 0;
    for (let seed = 0; seed < 400; seed++)
      if (repeats(fairRolls(seed, 31, 6), 6)!.pValue < 0.05) alarms++;
    expect(alarms / 400).toBeGreaterThan(0.02);
    expect(alarms / 400).toBeLessThan(0.08);
  });

  it('has nothing to test with fewer than four rolls or a single face', () => {
    expect(repeats([], 6)).toBeUndefined();
    expect(repeats([0, 1, 0], 2)).toBeUndefined();
    expect(repeats([2, 2, 2, 2, 2], 6)).toBeUndefined();
    expect(repeats([0, 1, 0, 1], 2)).toBeDefined();
  });
});

describe('transition test', () => {
  it('counts each face against the face right after it', () => {
    const result = transitions([0, 0, 1, 2, 0, 1], 3)!;
    expect(result.counts).toEqual([
      [1, 2, 0],
      [0, 0, 1],
      [1, 0, 0],
    ]);
  });

  it('works a 2 × 2 table out by hand', () => {
    // Pairs 00, 01, 11, 11, 10, 00: the table [[2, 1], [1, 2]], every row and column 3 of the 6 pairs.
    const result = transitions([0, 0, 1, 1, 1, 0, 0], 2)!;
    expect(result.counts).toEqual([
      [2, 1],
      [1, 2],
    ]);
    // Each cell expects 1.5: χ² = 4 · 0.25 / 1.5 = 2/3 on one degree of freedom.
    expect(result.statistic).toBeCloseTo(2 / 3, 12);
    expect(result.degreesOfFreedom).toBe(1);
    expect(result.pValue).toBeCloseTo(1 - chiSquareCdf(2 / 3, 1), 12);
    expect(result.most).toEqual({ from: 0, to: 0, observed: 2, expected: 1.5 });
  });

  it('names the pair furthest above its expectation, in standard units', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 5 }),
        fc.array(fc.nat(), { minLength: 6, maxLength: 80 }),
        (faces, raw) => {
          const sequence = raw.map((v) => v % faces);
          const result = transitions(sequence, faces);
          fc.pre(result !== undefined);
          const { counts, most } = result;
          const rows = counts.map((row) => row.reduce((s, c) => s + c, 0));
          const columns = counts.map((_, j) =>
            counts.reduce((s, row) => s + row[j], 0),
          );
          let best = { from: -1, to: -1, residual: -Infinity };
          counts.forEach((row, i) =>
            row.forEach((observed, j) => {
              if (rows[i] === 0 || columns[j] === 0) return;
              const expected = (rows[i] * columns[j]) / (sequence.length - 1);
              const residual = (observed - expected) / Math.sqrt(expected);
              if (residual > best.residual) best = { from: i, to: j, residual };
            }),
          );
          expect([most.from, most.to]).toEqual([best.from, best.to]);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('finds no dependence where every pair comes up equally often', () => {
    const result = transitions([0, 0, 1, 1, 0], 2)!;
    expect(result.statistic).toBe(0);
    expect(result.pValue).toBe(1);
  });

  it('names the follower a flipped die favours', () => {
    // A d6 that often lands on the opposite face (index 5 − i) of the previous roll.
    const source = seededSource(11);
    const rolls = [0];
    for (let i = 1; i < 400; i++)
      rolls.push(
        uniformInt(source, 3) === 0 ? 5 - rolls[i - 1] : uniformInt(source, 6),
      );
    const result = transitions(rolls, 6)!;
    expect(result.degreesOfFreedom).toBe(25);
    expect(result.pValue).toBeLessThan(1e-6);
    expect(result.most.to).toBe(5 - result.most.from);
    expect(result.most.observed).toBeGreaterThan(result.most.expected);
  });

  it('leaves out faces that never came up', () => {
    // A d6 entered with only three of its faces: a 3 × 3 table, four degrees of freedom.
    const result = transitions(fairRolls(3, 200, 3), 6)!;
    expect(result.degreesOfFreedom).toBe(4);
    expect(result.counts).toHaveLength(6);
    expect(result.counts[5]).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('keeps its 5 % on fair dice', () => {
    let alarms = 0;
    for (let seed = 0; seed < 300; seed++)
      if (transitions(fairRolls(seed, 181, 6), 6)!.pValue < 0.05) alarms++;
    expect(alarms / 300).toBeGreaterThan(0.015);
    expect(alarms / 300).toBeLessThan(0.09);
  });

  it('has nothing to test until two faces lead and two follow', () => {
    expect(transitions([], 6)).toBeUndefined();
    expect(transitions([3], 6)).toBeUndefined();
    expect(transitions([0, 1, 1], 2)).toBeUndefined();
    expect(transitions([0, 0, 0, 1], 2)).toBeUndefined();
    expect(transitions([0, 1, 1, 0], 2)).toBeDefined();
  });
});

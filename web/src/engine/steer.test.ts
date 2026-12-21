import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { chiSquareCdf } from './chiSquare';
import { customDie, standardDie, type Die } from './dice';
import { seededSource, type RandomSource } from './random';
import {
  affordable,
  drawByMass,
  faceProbabilities,
  isUniform,
  limitedTotal,
  MAX_WEIGHT,
  STEER_BUDGET,
  steerCost,
  steeredRoll,
  uniformUnit,
  validWeights,
  weightedDieDistribution,
  weightedIndex,
  type SteeredDie,
  type TotalLimit,
} from './steer';

function scripted(values: number[]): RandomSource {
  return { name: 'scripted', nextUint32: () => values.shift() as number };
}

/** The two draws uniformUnit turns into exactly `numerator / 2^53`. */
function unitDraws(numerator: number): number[] {
  const high = Math.floor(numerator / 2 ** 27);
  const low = numerator % 2 ** 27;
  return [high * 2 ** 6, low * 2 ** 5];
}

const fair = (die: Die): SteeredDie => ({
  die,
  weights: die.faces.map(() => 1),
});

/** Every combination of faces with its exact chance under the weights, the brute-force reference. */
function enumerate(
  dice: readonly SteeredDie[],
): { indices: number[]; total: number; probability: number }[] {
  let rows = [{ indices: [] as number[], total: 0, probability: 1 }];
  for (const { die, weights, negative } of dice) {
    const chances = faceProbabilities(weights);
    rows = rows.flatMap((row) =>
      die.faces.flatMap((face, index) =>
        weights[index] > 0
          ? [
              {
                indices: [...row.indices, index],
                // A die taken away counts its face negative.
                total:
                  row.total + (negative ? -(face as number) : (face as number)),
                probability: row.probability * chances[index],
              },
            ]
          : [],
      ),
    );
  }
  return rows;
}

function within(total: number, limit: TotalLimit): boolean {
  return (
    (limit.min === undefined || total >= limit.min) &&
    (limit.max === undefined || total <= limit.max)
  );
}

/** P(no worse a fit than this), for observed counts against expected chances. */
function chiSquarePValue(counts: number[], chances: number[]): number {
  const n = counts.reduce((a, b) => a + b, 0);
  const statistic = counts.reduce(
    (sum, count, index) =>
      sum + (count - n * chances[index]) ** 2 / (n * chances[index]),
    0,
  );
  return 1 - chiSquareCdf(statistic, counts.length - 1);
}

describe('weights', () => {
  it('accepts whole numbers 0 to MAX_WEIGHT, one per face, not all zero', () => {
    expect(validWeights([1, 0, MAX_WEIGHT], 3)).toBe(true);
    expect(validWeights([1, 2], 3)).toBe(false);
    expect(validWeights([1, 2, 3, 4], 3)).toBe(false);
    expect(validWeights([1, 1.5, 1], 3)).toBe(false);
    expect(validWeights([1, -1, 1], 3)).toBe(false);
    expect(validWeights([1, MAX_WEIGHT + 1, 1], 3)).toBe(false);
    expect(validWeights([0, 0, 0], 3)).toBe(false);
  });

  it('calls equal weights uniform', () => {
    expect(isUniform([2, 2, 2])).toBe(true);
    expect(isUniform([1, 1, 2])).toBe(false);
    expect(isUniform([2, 1, 1])).toBe(false);
  });

  it('gives each face its weight over the sum', () => {
    expect(faceProbabilities([1, 3, 0])).toEqual([0.25, 0.75, 0]);
  });
});

describe('weightedDieDistribution', () => {
  it('weighs each value by its faces and leaves faces of weight 0 out of the range', () => {
    expect(weightedDieDistribution([1, 2, 3, 4, 5], [0, 1, 0, 3, 0])).toEqual({
      min: 2,
      probabilities: [0.25, 0, 0.75],
    });
  });

  it('adds up faces that show the same value', () => {
    expect(weightedDieDistribution([1, 1, 2], [1, 1, 2])).toEqual({
      min: 1,
      probabilities: [0.5, 0.5],
    });
  });

  it('is the fair distribution for equal weights', () => {
    expect(weightedDieDistribution([1, 2, 3, 4], [5, 5, 5, 5])).toEqual({
      min: 1,
      probabilities: [0.25, 0.25, 0.25, 0.25],
    });
  });

  it('has no sum for symbol faces', () => {
    expect(() => weightedDieDistribution([1, '★'], [1, 1])).toThrow(
      new TypeError('a die with symbol faces has no sum'),
    );
  });
});

describe('weightedIndex', () => {
  it('walks a uniform integer below the sum of the weights through the faces', () => {
    const weights = [0, 2, 1, 0, 3];
    // The sum is 6: draws 0–5 land on faces 1, 1, 2, 4, 4, 4.
    expect(
      [0, 1, 2, 3, 4, 5].map((draw) =>
        weightedIndex(scripted([draw]), weights),
      ),
    ).toEqual([1, 1, 2, 4, 4, 4]);
  });

  it('matches the weights over many seeded draws (chi-square)', () => {
    const weights = [1, 2, 3, 0, 4];
    const source = seededSource(7);
    const counts = [0, 0, 0, 0, 0];
    for (let i = 0; i < 50_000; i++) counts[weightedIndex(source, weights)]++;
    expect(counts[3]).toBe(0);
    expect(
      chiSquarePValue(
        [counts[0], counts[1], counts[2], counts[4]],
        [0.1, 0.2, 0.3, 0.4],
      ),
    ).toBeGreaterThan(1e-4);
  });
});

describe('uniformUnit', () => {
  it('builds 53 bits from the top 26 of one draw and the top 27 of the next', () => {
    expect(uniformUnit(scripted([0, 0]))).toBe(0);
    expect(uniformUnit(scripted([2 ** 32 - 1, 2 ** 32 - 1]))).toBe(
      (2 ** 53 - 1) / 2 ** 53,
    );
    expect(uniformUnit(scripted([2 ** 6, 0]))).toBe(2 ** -26);
    expect(uniformUnit(scripted([2 ** 6 - 1, 2 ** 5 - 1]))).toBe(0);
    expect(uniformUnit(scripted([0, 2 ** 5]))).toBe(2 ** -53);
  });
});

describe('drawByMass', () => {
  const masses = [0, 1, 0, 3, 0];

  it('draws by cumulative mass, skipping impossible indices', () => {
    expect(drawByMass(scripted(unitDraws(0)), masses)).toBe(1);
    // u·4 just below 1 is still in the first quarter; at exactly 1 the next possible index starts.
    expect(drawByMass(scripted(unitDraws(2 ** 51 - 1)), masses)).toBe(1);
    expect(drawByMass(scripted(unitDraws(2 ** 51)), masses)).toBe(3);
    expect(drawByMass(scripted(unitDraws(2 ** 53 - 1)), masses)).toBe(3);
  });

  it('ends on the last possible index for the largest uniform, whatever the rounding', () => {
    expect(drawByMass(scripted(unitDraws(2 ** 53 - 1)), [0.1, 0.2, 0])).toBe(1);
    expect(
      drawByMass(scripted(unitDraws(2 ** 53 - 1)), [0.7, 0.1, 0.2, 0, 0]),
    ).toBe(2);
    expect(
      drawByMass(scripted(unitDraws(2 ** 53 - 1)), [1 / 3, 1 / 3, 1 / 3]),
    ).toBe(2);
  });

  it('draws a lone possible index for certain', () => {
    expect(drawByMass(scripted(unitDraws(2 ** 52)), [0, 0, 5])).toBe(2);
  });
});

describe('steerCost', () => {
  it('counts the partial sum lengths times the faces convolved onto them', () => {
    // The last d6 onto the empty sum: 1 × 6; the first d6 onto a sum of 6 values: 6 × 6.
    expect(steerCost([fair(standardDie(6)), fair(standardDie(6))])).toBe(42);
    // A d4 then a d10: 1 × 10, then (1 + 9) × 4.
    expect(steerCost([fair(standardDie(4)), fair(standardDie(10))])).toBe(50);
  });
});

describe('steeredRoll', () => {
  const d6 = standardDie(6);

  it('refuses a die none of whose faces may come up', () => {
    const dice = [fair(d6), { die: d6, weights: [0, 0, 0, 0, 0, 0] }];
    expect(steeredRoll(dice, undefined, seededSource(1))).toEqual({
      ok: false,
      problem: 'impossible',
    });
    expect(steeredRoll(dice, { min: 1 }, seededSource(1))).toEqual({
      ok: false,
      problem: 'impossible',
    });
    expect(limitedTotal(dice, {})).toBeUndefined();
  });

  it('draws each die on its own by its weights when the total is free', () => {
    const coin = customDie(['heads', 'tails']);
    const result = steeredRoll(
      [
        { die: d6, weights: [0, 0, 0, 0, 1, 1] },
        { die: coin, weights: [0, 1] },
      ],
      undefined,
      scripted([1, 0]),
    );
    expect(result).toEqual({
      ok: true,
      results: [
        { die: d6, faceIndex: 5, face: 6 },
        { die: coin, faceIndex: 1, face: 'tails' },
      ],
    });
  });

  it('refuses a total no allowed faces can make', () => {
    const dice = [
      { die: d6, weights: [1, 1, 1, 0, 0, 0] },
      fair(standardDie(4)),
    ];
    expect(steeredRoll(dice, { min: 8 }, seededSource(1))).toEqual({
      ok: false,
      problem: 'impossible',
    });
    expect(steeredRoll(dice, { max: 1 }, seededSource(1))).toEqual({
      ok: false,
      problem: 'impossible',
    });
    expect(limitedTotal(dice, { min: 8 })).toBeUndefined();
    expect(steeredRoll(dice, { min: 7, max: 7 }, seededSource(1))).toEqual({
      ok: true,
      results: [
        { die: d6, faceIndex: 2, face: 3 },
        { die: standardDie(4), faceIndex: 3, face: 4 },
      ],
    });
  });

  it('refuses a limit on the total of a pool too big to work out exactly', () => {
    const dice = Array.from({ length: 100 }, () => fair(standardDie(100)));
    expect(steerCost(dice)).toBeGreaterThan(STEER_BUDGET);
    expect(steeredRoll(dice, { min: 5000 }, seededSource(1))).toEqual({
      ok: false,
      problem: 'tooLarge',
    });
    // Without a limit on the total there is nothing to work out.
    expect(steeredRoll(dice, undefined, seededSource(1)).ok).toBe(true);
  });

  it('affords a limit up to the budget, not beyond', () => {
    // A two-valued die after a die spanning 2·10⁷ − 1 values: 2 + 2 · (2·10⁷ − 1) = 4·10⁷ exactly.
    const wide = fair(customDie([0, STEER_BUDGET / 2 - 2]));
    const coin = fair(customDie([0, 1]));
    expect(steerCost([coin, wide])).toBe(STEER_BUDGET);
    expect(affordable([coin, wide])).toBe(true);
    expect(affordable([fair(customDie([0, 1, 2])), wide])).toBe(false);
  });

  it('has no total to limit for symbol dice', () => {
    expect(() =>
      steeredRoll([fair(customDie(['★', '☐']))], { min: 1 }, seededSource(1)),
    ).toThrow(TypeError);
  });

  it('works out the limited total exactly: cut to the bounds and scaled back to 1', () => {
    const total = limitedTotal([fair(d6), fair(d6)], { min: 10 });
    expect(total?.min).toBe(2);
    expect(total?.probabilities.slice(0, 8)).toEqual(new Array(8).fill(0));
    expect(total?.probabilities[8]).toBeCloseTo(3 / 6, 12);
    expect(total?.probabilities[9]).toBeCloseTo(2 / 6, 12);
    expect(total?.probabilities[10]).toBeCloseTo(1 / 6, 12);
    expect(limitedTotal([fair(d6)], { max: 2 })?.probabilities).toEqual([
      0.5, 0.5, 0, 0, 0, 0,
    ]);
  });

  it('draws the faces from the exact conditional distribution (chi-square against enumeration)', () => {
    const dice: SteeredDie[] = [
      { die: d6, weights: [1, 1, 1, 1, 1, 1] },
      { die: standardDie(4), weights: [0, 2, 1, 3] },
      { die: customDie([1, 1, 5]), weights: [1, 1, 1] },
    ];
    const limit = { min: 7, max: 11 };
    const rows = enumerate(dice).filter((row) => within(row.total, limit));
    const mass = rows.reduce((sum, row) => sum + row.probability, 0);
    const chances = rows.map((row) => row.probability / mass);
    const keys = rows.map((row) => row.indices.join(','));
    const counts = new Array<number>(rows.length).fill(0);
    const source = seededSource(2024);
    for (let i = 0; i < 60_000; i++) {
      const result = steeredRoll(dice, limit, source);
      if (!result.ok) throw new Error('unexpected refusal');
      const key = result.results.map((r) => r.faceIndex).join(',');
      counts[keys.indexOf(key)]++;
    }
    expect(counts.every((count) => count > 0)).toBe(true);
    expect(chiSquarePValue(counts, chances)).toBeGreaterThan(1e-4);
  });

  it('draws dice taken away from the exact conditional distribution (chi-square against enumeration)', () => {
    // 1d20-1d4 limited to 10 or more, the d4 loaded towards 1: the d4's faces count negative.
    const dice: SteeredDie[] = [
      fair(standardDie(20)),
      { die: standardDie(4), weights: [3, 1, 1, 1], negative: true },
    ];
    const limit = { min: 10, max: 14 };
    const total = limitedTotal(dice, limit);
    expect(total?.min).toBe(1 - 4);
    const rows = enumerate(dice).filter((row) => within(row.total, limit));
    const mass = rows.reduce((sum, row) => sum + row.probability, 0);
    // The lowest total within the limit is 10 (11 − 1), and its chance is the enumerated one.
    expect(rows.map((row) => row.total).sort((a, b) => a - b)[0]).toBe(10);
    expect(total?.probabilities[10 - (1 - 4)]).toBeCloseTo(
      rows
        .filter((row) => row.total === 10)
        .reduce((sum, row) => sum + row.probability, 0) / mass,
      12,
    );
    const chances = rows.map((row) => row.probability / mass);
    const keys = rows.map((row) => row.indices.join(','));
    const counts = new Array<number>(rows.length).fill(0);
    const source = seededSource(4);
    for (let i = 0; i < 40_000; i++) {
      const result = steeredRoll(dice, limit, source);
      if (!result.ok) throw new Error('unexpected refusal');
      const key = result.results.map((r) => r.faceIndex).join(',');
      counts[keys.indexOf(key)]++;
    }
    expect(counts.every((count) => count > 0)).toBe(true);
    expect(chiSquarePValue(counts, chances)).toBeGreaterThan(1e-4);
  });

  it('only ever yields allowed faces and totals within the limit (property)', () => {
    const steeredDie = fc
      .array(fc.integer({ min: -3, max: 8 }), { minLength: 2, maxLength: 5 })
      .chain((faces) =>
        fc.record({
          die: fc.constant(customDie(faces)),
          weights: fc
            .array(fc.integer({ min: 0, max: 3 }), {
              minLength: faces.length,
              maxLength: faces.length,
            })
            .filter((weights) => weights.some((w) => w > 0)),
          // Some dice taken away (1d20-1d4).
          negative: fc.boolean(),
        }),
      );
    fc.assert(
      fc.property(
        fc.array(steeredDie, { minLength: 1, maxLength: 4 }),
        fc.option(fc.integer({ min: -6, max: 24 }), { nil: undefined }),
        fc.option(fc.integer({ min: -6, max: 24 }), { nil: undefined }),
        fc.integer({ min: -5, max: 5 }),
        fc.integer(),
        (dice, min, max, modifier, seed) => {
          const limit = { min, max, modifier };
          const result = steeredRoll(dice, limit, seededSource(seed));
          const possible = enumerate(dice).some((row) =>
            within(row.total + modifier, limit),
          );
          expect(result.ok).toBe(possible);
          expect(limitedTotal(dice, limit) !== undefined).toBe(possible);
          if (!result.ok) return;
          result.results.forEach((r, index) =>
            expect(dice[index].weights[r.faceIndex]).toBeGreaterThan(0),
          );
          const total = result.results.reduce(
            (sum, r, index) =>
              sum +
              (dice[index].negative ? -(r.face as number) : (r.face as number)),
            0,
          );
          expect(within(total + modifier, limit)).toBe(true);
        },
      ),
      { seed: 74, numRuns: 300 },
    );
  });

  it('gives the exact limited total distribution for small pools (property)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 6 }), {
          minLength: 1,
          maxLength: 3,
        }),
        fc.integer({ min: 1, max: 12 }),
        (sides, min) => {
          const dice = sides.map((n) => fair(standardDie(n)));
          const rows = enumerate(dice).filter((row) => row.total >= min);
          const total = limitedTotal(dice, { min });
          if (rows.length === 0) {
            expect(total).toBeUndefined();
            return;
          }
          const mass = rows.reduce((sum, row) => sum + row.probability, 0);
          for (const row of rows)
            expect(
              total?.probabilities[row.total - (total?.min ?? 0)],
            ).toBeCloseTo(
              rows
                .filter((other) => other.total === row.total)
                .reduce((sum, other) => sum + other.probability, 0) / mass,
              12,
            );
        },
      ),
      { seed: 72, numRuns: 200 },
    );
  });

  describe('with a flat modifier', () => {
    it('bounds the total the table sees, faces plus modifier', () => {
      const dice = [fair(d6)];
      // 1d6+10: totals 11 to 16; at least 12 leaves 12 to 16, a fifth each.
      const total = limitedTotal(dice, { min: 12, modifier: 10 });
      expect(total?.min).toBe(11);
      expect(total?.probabilities).toEqual([0, 0.2, 0.2, 0.2, 0.2, 0.2]);
      expect(limitedTotal(dice, { min: 17, modifier: 10 })).toBeUndefined();
      expect(limitedTotal(dice, { max: 10, modifier: 10 })).toBeUndefined();
      expect(
        steeredRoll(
          [fair(d6), fair(d6)],
          { min: 14, modifier: 2 },
          seededSource(3),
        ),
      ).toEqual({
        ok: true,
        results: [
          { die: d6, faceIndex: 5, face: 6 },
          { die: d6, faceIndex: 5, face: 6 },
        ],
      });
      expect(
        steeredRoll(
          [fair(d6), fair(d6)],
          { min: 15, modifier: 2 },
          seededSource(3),
        ),
      ).toEqual({ ok: false, problem: 'impossible' });
      // A negative modifier moves the other way: 2d6-3 makes -1 only with two 1s.
      expect(
        steeredRoll(
          [fair(d6), fair(d6)],
          { max: -1, modifier: -3 },
          seededSource(3),
        ),
      ).toEqual({
        ok: true,
        results: [
          { die: d6, faceIndex: 0, face: 1 },
          { die: d6, faceIndex: 0, face: 1 },
        ],
      });
    });

    it('draws exactly the faces of the same limit on the dice alone, shifted (property)', () => {
      fc.assert(
        fc.property(
          fc.array(fc.integer({ min: 2, max: 8 }), {
            minLength: 1,
            maxLength: 3,
          }),
          fc.integer({ min: -10, max: 10 }),
          fc.integer({ min: 1, max: 20 }),
          fc.integer({ min: 0, max: 6 }),
          fc.integer(),
          (sides, modifier, low, span, seed) => {
            const dice = sides.map((n) => fair(standardDie(n)));
            const shifted = steeredRoll(
              dice,
              { min: low + modifier, max: low + span + modifier, modifier },
              seededSource(seed),
            );
            const plain = steeredRoll(
              dice,
              { min: low, max: low + span },
              seededSource(seed),
            );
            expect(shifted).toEqual(plain);
            const total = limitedTotal(dice, {
              min: low + modifier,
              max: low + span + modifier,
              modifier,
            });
            const base = limitedTotal(dice, { min: low, max: low + span });
            expect(total && { ...total, min: total.min - modifier }).toEqual(
              base,
            );
          },
        ),
        { seed: 85, numRuns: 200 },
      );
    });
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { HEAVY_TEST_TIMEOUT } from '@/lib/testTimeouts';

import { logGamma } from './chiSquare';
import { seededSource, type RandomSource } from './random';
import {
  DEFAULT_TOLERANCE,
  LAB_ALPHA,
  OUTLOOK_LIMIT,
  PRIOR_ROLLS_PER_FACE,
  TOLERANCES,
  facePrior,
  fairFunnel,
  faceBounds,
  loadedChances,
  logEvidence,
  logMixtureRatio,
  rollsToCertify,
  rollsToDetect,
  sequentialTest,
  shrunkChances,
  withinTolerance,
} from './sequential';

/** A face index drawn with the given chances. */
function draw(source: RandomSource, chances: readonly number[]): number {
  let u = source.nextUint32() / 2 ** 32;
  for (let index = 0; index < chances.length - 1; index++) {
    if (u < chances[index]) return index;
    u -= chances[index];
  }
  return chances.length - 1;
}

function rollsOf(
  seed: number,
  chances: readonly number[],
  rolls: number,
): number[] {
  const source = seededSource(seed);
  return Array.from({ length: rolls }, () => draw(source, chances));
}

const fair = (faces: number) => new Array<number>(faces).fill(1 / faces);

/** The rolls until the live test first calls the die biased, or `limit` if it never does. */
function stoppingTime(
  seed: number,
  chances: readonly number[],
  limit: number,
): number {
  const source = seededSource(seed);
  const counts = new Array<number>(chances.length).fill(0);
  for (let rolls = 1; rolls <= limit; rolls++) {
    counts[draw(source, chances)]++;
    if (logEvidence(counts) >= Math.log(1 / LAB_ALPHA)) return rolls;
  }
  return limit;
}

const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

describe('the mixture martingale', () => {
  it('uses a prior centred on fairness, worth four rolls of every face', () => {
    expect(facePrior(6)).toEqual({ a: 4, b: 20 });
    expect(PRIOR_ROLLS_PER_FACE).toBe(4);
    const { a, b } = facePrior(20);
    expect(a / (a + b)).toBeCloseTo(1 / 20, 12);
  });

  it('starts at 1 and matches the beta-binomial integral', () => {
    expect(logMixtureRatio(0, 0, 1 / 6, 6)).toBeCloseTo(0, 12);
    // ∫ θ³(1−θ)⁷ dBeta(4, 20) / (1/6)³(5/6)⁷, by the midpoint rule.
    const { a, b } = facePrior(6);
    const logB = logGamma(a) + logGamma(b) - logGamma(a + b);
    let integral = 0;
    const steps = 200_000;
    for (let i = 0; i < steps; i++) {
      const theta = (i + 0.5) / steps;
      integral +=
        Math.exp(
          (a - 1 + 3) * Math.log(theta) +
            (b - 1 + 7) * Math.log(1 - theta) -
            logB,
        ) / steps;
    }
    const direct = Math.log(integral / ((1 / 6) ** 3 * (5 / 6) ** 7));
    expect(logMixtureRatio(3, 10, 1 / 6, 6)).toBeCloseTo(direct, 6);
  });

  it('is a martingale for a fair die: the next roll keeps the evidence on average', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 20 }).chain((faces) =>
          fc.array(fc.integer({ min: 0, max: 40 }), {
            minLength: faces,
            maxLength: faces,
          }),
        ),
        (counts) => {
          const faces = counts.length;
          const next = counts.reduce(
            (sum, _, face) =>
              sum +
              Math.exp(
                logEvidence(counts.map((c, i) => (i === face ? c + 1 : c))),
              ) /
                faces,
            0,
          );
          const now = Math.exp(logEvidence(counts));
          expect(Math.abs(next - now) / now).toBeLessThan(1e-9);
        },
      ),
    );
  });

  it('starts at evidence 1 before any roll', () => {
    expect(logEvidence([0, 0, 0, 0, 0, 0])).toBeCloseTo(0, 12);
  });

  it(
    'keeps false alarms of a fair die below α however long one looks (Ville)',
    () => {
      const runs = 200;
      let alarms = 0;
      for (let seed = 1; seed <= runs; seed++)
        if (stoppingTime(seed, fair(6), 1500) < 1500) alarms++;
      expect(alarms / runs).toBeLessThanOrEqual(LAB_ALPHA);
    },
    HEAVY_TEST_TIMEOUT,
  );

  it(
    'catches a loaded die about as fast as the fixed-size test plans for',
    () => {
      const chances = loadedChances(6, 1.5);
      const times = Array.from({ length: 40 }, (_, seed) =>
        stoppingTime(seed + 1, chances, 5000),
      );
      expect(times.every((time) => time < 5000)).toBe(true);
      const typical = median(times);
      // The fixed-size chi-square test needs 257 rolls for 80 % power against this die.
      expect(typical).toBeGreaterThan(100);
      expect(typical).toBeLessThan(400);
      // The outlook is the typical path; it lands near the simulated median.
      const outlook = rollsToDetect(chances) as number;
      expect(outlook / typical).toBeGreaterThan(0.6);
      expect(outlook / typical).toBeLessThan(1.6);
    },
    HEAVY_TEST_TIMEOUT,
  );
});

describe('confidence sequences', () => {
  it('cover everything before the first roll', () => {
    expect(faceBounds(0, 0, 6)).toEqual({ lower: 0, upper: 1 });
    expect(fairFunnel(0, 6)).toEqual({ lower: 0, upper: 1 });
  });

  it('reach the edges when a face never or always came up', () => {
    expect(faceBounds(0, 30, 6).lower).toBe(0);
    expect(faceBounds(30, 30, 6).upper).toBe(1);
    expect(faceBounds(5, 30, 6).lower).toBeGreaterThan(0);
  });

  it('give 1 as the upper bound where floating point cannot get past it', () => {
    expect(faceBounds(99_999, 100_000, 6).upper).toBe(1);
  });

  it('hold the observed share and sit where the evidence meets k/α', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 20 }),
        fc.integer({ min: 1, max: 2000 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (faces, rolls, fraction) => {
          const hits = Math.round(fraction * rolls);
          const { lower, upper } = faceBounds(hits, rolls, faces);
          expect(lower).toBeLessThanOrEqual(hits / rolls);
          expect(upper).toBeGreaterThanOrEqual(hits / rolls);
          const threshold = Math.log(faces / LAB_ALPHA);
          if (lower > 1e-9)
            expect(
              logMixtureRatio(hits, rolls, lower, faces) - threshold,
            ).toBeCloseTo(0, 4);
          if (upper < 1 - 1e-9)
            expect(
              logMixtureRatio(hits, rolls, upper, faces) - threshold,
            ).toBeCloseTo(0, 4);
        },
      ),
    );
  });

  it('narrow as rolls come in', () => {
    const width = (rolls: number) => {
      const { lower, upper } = faceBounds(rolls / 6, rolls, 6);
      return upper - lower;
    };
    expect(width(60)).toBeGreaterThan(width(600));
    expect(width(600)).toBeGreaterThan(width(6000));
  });

  it('draw the fair funnel: a count is inside exactly when the face is not flagged', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 20 }),
        fc.integer({ min: 1, max: 3000 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (faces, rolls, fraction) => {
          const hits = Math.round(fraction * rolls);
          const { lower, upper } = fairFunnel(rolls, faces);
          const flagged =
            logMixtureRatio(hits, rolls, 1 / faces, faces) >=
            Math.log(faces / LAB_ALPHA);
          const share = hits / rolls;
          // Away from the edge itself, where the bisection's last digits decide.
          if (Math.abs(share - lower) > 1e-6 && Math.abs(share - upper) > 1e-6)
            expect(share > lower && share < upper).toBe(!flagged);
        },
      ),
    );
  });

  it('let the funnel open fully for the first rolls and close in later', () => {
    expect(fairFunnel(3, 6)).toEqual({ lower: 0, upper: 1 });
    const late = fairFunnel(6000, 6);
    expect(late.lower).toBeGreaterThan(0.14);
    expect(late.upper).toBeLessThan(0.19);
  });
});

describe('equivalence: within tolerance', () => {
  it('needs rolls, and an even record of enough of them', () => {
    expect(withinTolerance([0, 0, 0, 0, 0, 0], 0.5)).toBe(false);
    expect(withinTolerance([10, 10, 10, 10, 10, 10], 0.5)).toBe(false);
    expect(withinTolerance([100, 100, 100, 100, 100, 100], 0.5)).toBe(true);
    expect(withinTolerance([150, 100, 100, 100, 100, 50], 0.5)).toBe(false);
  });

  it('offers rough, careful and strict tolerances', () => {
    expect(TOLERANCES).toEqual([0.1, 0.25, 0.5]);
    expect(TOLERANCES).toContain(DEFAULT_TOLERANCE);
  });
});

describe('outlooks', () => {
  it('plan a certificate for a fair die, longer for stricter tolerances and more faces', () => {
    const d6 = rollsToCertify(fair(6), 0.5) as number;
    const d6strict = rollsToCertify(fair(6), 0.25) as number;
    const d20 = rollsToCertify(fair(20), 0.5) as number;
    expect(d6).toBeGreaterThan(150);
    expect(d6).toBeLessThan(500);
    expect(d6strict).toBeGreaterThan(d6);
    expect(d20).toBeGreaterThan(d6);
    expect(
      withinTolerance(
        fair(6).map((c) => c * d6),
        0.5,
      ),
    ).toBe(true);
    expect(
      withinTolerance(
        fair(6).map((c) => c * (d6 - 1)),
        0.5,
      ),
    ).toBe(false);
  });

  it('promise no certificate for a die outside the tolerance, or one too far off', () => {
    expect(rollsToCertify(loadedChances(6, 1.6), 0.5)).toBeUndefined();
    expect(rollsToCertify(fair(20), 0.01)).toBeUndefined();
  });

  it('expect no detection of a fair die, and give up on tiny biases', () => {
    expect(rollsToDetect(fair(6))).toBeUndefined();
    expect(rollsToDetect(loadedChances(20, 1.001))).toBeUndefined();
    expect(OUTLOOK_LIMIT).toBe(100_000);
  });

  it('start from the rolls already made', () => {
    const chances = loadedChances(6, 2);
    const total = rollsToDetect(chances) as number;
    expect(rollsToDetect(chances, LAB_ALPHA, total + 50)).toBe(total + 50);
    expect(rollsToDetect(chances, LAB_ALPHA, 1)).toBe(total);
  });

  it('load one face and spread the rest', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 20 }),
        fc.double({ min: 0, max: 5, noNaN: true }),
        (faces, factor) => {
          const chances = loadedChances(faces, factor);
          expect(chances).toHaveLength(faces);
          expect(chances.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
        },
      ),
    );
  });

  it('shrink observed shares towards fair by what chance alone explains', () => {
    expect(shrunkChances([0, 0, 0])).toEqual([1 / 3, 1 / 3, 1 / 3]);
    expect(shrunkChances([5, 5, 5])).toEqual([1 / 3, 1 / 3, 1 / 3]);
    // χ² = 1.2 < k − 1: nothing beyond chance.
    expect(shrunkChances([6, 4, 5])).toEqual([1 / 3, 1 / 3, 1 / 3]);
    const shrunk = shrunkChances([100, 0, 0]);
    expect(shrunk[0]).toBeLessThan(1);
    expect(shrunk[0]).toBeGreaterThan(0.9);
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 200 }), {
          minLength: 2,
          maxLength: 20,
        }),
        (counts) => {
          const shrunkShares = shrunkChances(counts);
          expect(shrunkShares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
          const rolls = counts.reduce((a, b) => a + b, 0);
          shrunkShares.forEach((share, i) => {
            const observed = rolls === 0 ? share : counts[i] / rolls;
            const p = 1 / counts.length;
            expect(Math.abs(share - p)).toBeLessThanOrEqual(
              Math.abs(observed - p) + 1e-12,
            );
          });
        },
      ),
    );
  });
});

describe('the live test', () => {
  it('refuses dice with fewer than two faces and faces not on the die', () => {
    expect(() => sequentialTest([], 1)).toThrow(RangeError);
    expect(() => sequentialTest([], 2.5)).toThrow(RangeError);
    expect(() => sequentialTest([6], 6)).toThrow(RangeError);
    expect(() => sequentialTest([-1], 6)).toThrow(RangeError);
    expect(() => sequentialTest([0.5], 6)).toThrow(RangeError);
  });

  it('says keep rolling before the first roll, with a plan for a fair die', () => {
    const report = sequentialTest([], 6);
    expect(report.verdict).toBe('keepRolling');
    expect(report.rolls).toBe(0);
    expect(report.pValue).toBe(1);
    expect(report.logEvidence).toBe(0);
    expect(report.peakAt).toBe(0);
    expect(report.crossedAt).toBeUndefined();
    expect(report.outlook.toFair).toBe(
      rollsToCertify(fair(6), DEFAULT_TOLERANCE),
    );
    expect(report.outlook.toBiased).toBeUndefined();
    expect(report.faceReports[0]).toEqual({
      count: 0,
      share: 1 / 6,
      lower: 0,
      upper: 1,
      relative: 0,
    });
    expect(report.alpha).toBe(LAB_ALPHA);
    expect(report.tolerance).toBe(DEFAULT_TOLERANCE);
  });

  it('calls a die that only shows one face biased, and names the face', () => {
    const report = sequentialTest(new Array<number>(30).fill(0), 6);
    expect(report.verdict).toBe('biased');
    expect(report.crossedAt).toBeLessThan(30);
    expect(report.pValue).toBeLessThan(LAB_ALPHA);
    expect(report.faceReports[0].flag).toBe('often');
    expect(report.outlook).toEqual({});
    expect(report.deviation.lower).toBeGreaterThan(0);
    expect(report.history).toHaveLength(30);
  });

  it('flags faces that never come up as too rare', () => {
    const sequence = Array.from({ length: 600 }, (_, i) => i % 3);
    const report = sequentialTest(sequence, 6);
    expect(report.verdict).toBe('biased');
    expect(report.faceReports[5].flag).toBe('rarely');
  });

  it('says it looks fair once an even record is long enough', () => {
    const sequence = Array.from({ length: 600 }, (_, i) => i % 6);
    const report = sequentialTest(sequence, 6, { tolerance: 0.5 });
    expect(report.verdict).toBe('looksFair');
    expect(report.deviation.upper).toBeLessThanOrEqual(0.5);
    expect(report.outlook.toFair).toBeUndefined();
    expect(report.faceReports.every((face) => face.flag === undefined)).toBe(
      true,
    );
  });

  it('calls a die slightly biased when the bias is real but inside the tolerance', () => {
    // Face 0 comes up 20 % too often (exactly so, in a long cycle), face 5 20 % too rarely.
    const cycle = [
      0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 4, 4, 4, 4,
      4, 5, 5, 5, 5,
    ];
    const sequence = Array.from(
      { length: 30_000 },
      (_, i) => cycle[(i * 7) % 30],
    );
    const report = sequentialTest(sequence, 6, { tolerance: 0.5 });
    expect(report.verdict).toBe('slightlyBiased');
    expect(report.faceReports[0].flag).toBe('often');
  });

  it('gives an outlook to bias for a die that looks off but is not yet called', () => {
    const sequence = [0, 0, 0, 1, 0, 2, 0, 3, 0, 4, 5];
    const report = sequentialTest(sequence, 6);
    expect(report.verdict).toBe('keepRolling');
    expect(report.outlook.toBiased).toBeGreaterThan(0);
  });

  it('keeps every statement consistent, roll after roll', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 12 }).chain((faces) =>
          fc.tuple(
            fc.constant(faces),
            fc.array(fc.integer({ min: 0, max: faces - 1 }), {
              maxLength: 150,
            }),
            fc.constantFrom(...TOLERANCES),
          ),
        ),
        ([faces, sequence, tolerance]) => {
          const report = sequentialTest(sequence, faces, { tolerance });
          const shorter = sequentialTest(sequence.slice(0, -1), faces, {
            tolerance,
          });
          // The anytime p-value never goes back up, and once biased, always biased.
          expect(report.pValue).toBeLessThanOrEqual(shorter.pValue);
          if (shorter.crossedAt !== undefined)
            expect(report.crossedAt).toBe(shorter.crossedAt);
          expect(report.pValue).toBeCloseTo(
            Math.min(1, Math.exp(-report.peakLogEvidence)),
            12,
          );
          expect(report.history).toHaveLength(sequence.length);
          // A flagged face always comes with the biased verdict.
          if (report.faceReports.some((face) => face.flag))
            expect(report.crossedAt).toBeDefined();
          // The observed deviation lies inside its interval.
          expect(report.deviation.lower).toBeLessThanOrEqual(
            report.deviation.estimate + 1e-9,
          );
          expect(report.deviation.estimate).toBeLessThanOrEqual(
            report.deviation.upper + 1e-9,
          );
          expect(['biased', 'slightlyBiased'].includes(report.verdict)).toBe(
            report.crossedAt !== undefined,
          );
          expect(report.counts.reduce((a, b) => a + b, 0)).toBe(
            sequence.length,
          );
        },
      ),
      { numRuns: 60 },
    );
  });

  it('matches rolls drawn from a fair die: mostly keep rolling early, rarely biased', () => {
    const report = sequentialTest(rollsOf(7, fair(20), 200), 20);
    expect(report.verdict).toBe('keepRolling');
    expect(report.outlook.toFair).toBeGreaterThan(0);
  });
});

/** Faces dealt round-robin until each count is used up, so no face runs ahead early. */
function interleave(counts: readonly number[]): number[] {
  const left = [...counts];
  const sequence: number[] = [];
  while (left.some((count) => count > 0))
    left.forEach((count, face) => {
      if (count > 0) {
        sequence.push(face);
        left[face]--;
      }
    });
  return sequence;
}

describe('the live test, in detail', () => {
  it('keeps the evidence finite for a long one-sided record', () => {
    expect(Number.isFinite(logEvidence([5000, 0, 0, 0, 0, 0]))).toBe(true);
  });

  it('closes the fair funnel inside (0, 1) once rolls rule out its edges', () => {
    const funnel = fairFunnel(600, 6);
    expect(funnel.lower).toBeGreaterThan(0);
    expect(funnel.lower).toBeLessThan(1 / 6);
    expect(funnel.upper).toBeGreaterThan(1 / 6);
    expect(funnel.upper).toBeLessThan(1);
  });

  it('fits a tolerance only when every face’s whole interval does', () => {
    expect(withinTolerance([1000, 1000, 1000, 1000, 1000, 1000], 0.5)).toBe(
      true,
    );
    // Face 0's interval still reaches below 1/12, or above 1/4, while the others fit.
    expect(withinTolerance([120, 216, 216, 216, 216, 216], 0.5)).toBe(false);
    expect(withinTolerance([276, 185, 185, 185, 185, 184], 0.5)).toBe(false);
    // Face 0 is surely outside, below 1/12 or above 1/4, while the others fit.
    expect(withinTolerance([0, 1200, 1200, 1200, 1200, 1200], 0.5)).toBe(false);
    expect(withinTolerance([3000, 1000, 1000, 1000, 1000, 1000], 0.5)).toBe(
      false,
    );
  });

  it('gives up past the outlook limit even when it starts close to it', () => {
    // Typically detected after about 100,700 rolls: just past the limit.
    expect(
      rollsToDetect(loadedChances(6, 1.03), LAB_ALPHA, 60_000),
    ).toBeUndefined();
  });

  it('shrinks a spread a little above what chance explains', () => {
    // χ² = 6.4 on 5 degrees of freedom: s = √(1 − 5/6.4).
    const s = Math.sqrt(1 - 5 / 6.4);
    expect(shrunkChances([14, 14, 10, 10, 6, 6])[0]).toBeCloseTo(
      1 / 6 + s * (14 / 60 - 1 / 6),
      12,
    );
  });

  it('names the problem in its errors', () => {
    expect(() => sequentialTest([], 1)).toThrow(
      'a test needs at least two faces',
    );
    expect(() => sequentialTest([7], 6)).toThrow(
      'face index 7 is not on the die',
    );
  });

  it('records the evidence after each roll, the last one as the current', () => {
    const report = sequentialTest([0, 1, 2, 0, 0], 6);
    expect(report.history[0]).toBeCloseTo(logEvidence([1, 0, 0, 0, 0, 0]), 12);
    expect(report.history[2]).toBeCloseTo(logEvidence([1, 1, 1, 0, 0, 0]), 12);
    expect(report.logEvidence).toBe(report.history[4]);
    expect(report.logEvidence).toBeCloseTo(logEvidence([3, 1, 1, 0, 0, 0]), 12);
    // Face 0 came up 3/5 of the time: 2.6 times more than its 1/6.
    expect(report.deviation.estimate).toBeCloseTo(2.6, 12);
    expect(report).not.toHaveProperty('crossedAt');
    expect(report.outlook.toBiased).toBe(
      (rollsToDetect(shrunkChances(report.counts), LAB_ALPHA, 6) ?? NaN) - 5,
    );
  });

  it('counts the outlook to a certificate from the rolls already made', () => {
    const even = sequentialTest([0, 1, 2, 3, 4, 5], 6);
    expect(even.outlook.toFair).toBe(
      (rollsToCertify(
        shrunkChances(even.counts),
        DEFAULT_TOLERANCE,
        LAB_ALPHA,
        7,
      ) ?? NaN) - 6,
    );
  });

  it('calls a die biased once the average crosses, before any single face does', () => {
    const alternating = Array.from({ length: 80 }, (_, index) => index % 2);
    expect(sequentialTest(alternating, 6).crossedAt).toBe(27);
    expect(logEvidence([13, 13, 0, 0, 0, 0])).toBeLessThan(
      Math.log(1 / LAB_ALPHA),
    );
    expect(logEvidence([14, 13, 0, 0, 0, 0])).toBeGreaterThanOrEqual(
      Math.log(1 / LAB_ALPHA),
    );
    // Neither face alone is past k/α at roll 27.
    expect(logMixtureRatio(14, 27, 1 / 6, 6)).toBeLessThan(
      Math.log(6 / LAB_ALPHA),
    );
  });

  it('gives an outlook to bias even when one face looks exactly fair', () => {
    const report = sequentialTest(interleave([10, 20, 10, 10, 5, 5]), 6);
    expect(shrunkChances(report.counts)[0]).toBe(1 / 6);
    expect(report.verdict).toBe('keepRolling');
    expect(report.outlook.toBiased).toBeGreaterThan(0);
  });
});

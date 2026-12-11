import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { HEAVY_TEST_TIMEOUT } from '@/lib/testTimeouts';

import { luckInterval, rankWithUncertainty, type Interval } from './compare';
import { seededSource } from './random';
import { LAB_ALPHA } from './sequential';

const d20 = Array.from({ length: 20 }, (_, i) => i + 1);

describe('luck interval', () => {
  it('has nothing to say without rolls, for symbol dice or dice with one value', () => {
    expect(luckInterval(d20, [])).toBeUndefined();
    expect(luckInterval(['★', '☐'], [0, 1])).toBeUndefined();
    expect(luckInterval([3, 3, 3], [0, 1])).toBeUndefined();
  });

  it('centres on the standardised average and narrows with rolls', () => {
    const top = luckInterval(d20, [19]) as Interval;
    const sd = Math.sqrt((20 * 20 - 1) / 12);
    expect(top.estimate).toBeCloseTo(9.5 / sd, 12);
    const few = luckInterval(d20, [0, 19]) as Interval;
    const many = luckInterval(
      d20,
      Array.from({ length: 400 }, (_, i) => i % 20),
    ) as Interval;
    expect(few.estimate).toBeCloseTo(0, 12);
    expect(many.estimate).toBeCloseTo(0, 12);
    expect(many.upper - many.lower).toBeLessThan(few.upper - few.lower);
    expect(many.lower).toBeLessThan(0);
    expect(many.upper).toBeGreaterThan(0);
  });

  it(
    'covers a fair die’s true luck of 0 at all times, nearly always',
    () => {
      let misses = 0;
      const runs = 100;
      for (let seed = 1; seed <= runs; seed++) {
        const source = seededSource(seed);
        const faces: number[] = [];
        let missed = false;
        for (let roll = 0; roll < 400 && !missed; roll++) {
          faces.push(source.nextUint32() % 20);
          const interval = luckInterval(d20, faces) as Interval;
          missed = interval.lower > 0 || interval.upper < 0;
        }
        if (missed) misses++;
      }
      expect(misses / runs).toBeLessThanOrEqual(LAB_ALPHA);
    },
    HEAVY_TEST_TIMEOUT,
  );

  it('is symmetric around its estimate', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 19 }), {
          minLength: 1,
          maxLength: 200,
        }),
        (indices) => {
          const interval = luckInterval(d20, indices) as Interval;
          expect(interval.upper - interval.estimate).toBeCloseTo(
            interval.estimate - interval.lower,
            9,
          );
        },
      ),
    );
  });
});

describe('ranking with uncertainty', () => {
  const entry = (
    item: string,
    estimate: number,
    lower: number,
    upper: number,
  ) => ({
    item,
    interval: { estimate, lower, upper },
  });

  it('names a clear leader only when its interval clears all others', () => {
    const clear = rankWithUncertainty(
      [entry('b', 0.4, 0.3, 0.5), entry('a', 0.1, 0.05, 0.2)],
      'lower',
    );
    expect(clear.ranked.map((r) => r.item)).toEqual(['a', 'b']);
    expect(clear.ranked.map((r) => r.place)).toEqual([1, 2]);
    expect(clear.clear).toBe(true);
    expect(clear.ranked[1].contender).toBe(false);

    const unclear = rankWithUncertainty(
      [entry('a', 0.1, 0, 0.45), entry('b', 0.4, 0.3, 0.5)],
      'lower',
    );
    expect(unclear.clear).toBe(false);
    expect(unclear.ranked[1].contender).toBe(true);
  });

  it('ranks the highest first when higher is better', () => {
    const ranking = rankWithUncertainty(
      [entry('low', -0.2, -0.3, -0.1), entry('high', 0.5, 0.4, 0.6)],
      'higher',
    );
    expect(ranking.ranked[0].item).toBe('high');
    expect(ranking.clear).toBe(true);
  });

  it('never calls a single die or no dice a clear leader', () => {
    expect(rankWithUncertainty([], 'lower')).toEqual({
      ranked: [],
      clear: false,
    });
    expect(rankWithUncertainty([entry('a', 0, 0, 0)], 'lower').clear).toBe(
      false,
    );
  });

  it('marks as contenders exactly the intervals that overlap the leader', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc
            .tuple(
              fc.double({ min: -1, max: 1, noNaN: true }),
              fc.double({ min: 0, max: 1, noNaN: true }),
            )
            .map(([estimate, half]) => ({
              item: estimate,
              interval: {
                estimate,
                lower: estimate - half,
                upper: estimate + half,
              },
            })),
          { minLength: 1, maxLength: 8 },
        ),
        (entries) => {
          const { ranked, clear } = rankWithUncertainty(entries, 'lower');
          const leader = ranked[0].interval;
          expect(leader.estimate).toBe(
            Math.min(...entries.map((e) => e.interval.estimate)),
          );
          for (const r of ranked.slice(1))
            expect(r.contender).toBe(
              r.interval.lower <= leader.upper &&
                r.interval.upper >= leader.lower,
            );
          expect(clear).toBe(
            ranked.length > 1 && ranked.slice(1).every((r) => !r.contender),
          );
        },
      ),
    );
  });
});

describe('luck and ranking, in detail', () => {
  it('has nothing to say for a die with any symbol face', () => {
    expect(luckInterval([1, '★', 3], [0, 2])).toBeUndefined();
  });

  it('follows Robbins’ normal mixture boundary', () => {
    const faces = [1, 2, 3, 4, 5, 6];
    const indices = [5, 5, 0, 3, 2, 5, 1, 4];
    const sd = Math.sqrt(35 / 12);
    const n = indices.length;
    // Sub-Gaussian proxy: half the standardised range.
    const s = 5 / sd / 2;
    const v = n * s * s;
    const rho = 100 * s * s;
    const half =
      Math.sqrt(
        2 * (v + rho) * Math.log(Math.sqrt((v + rho) / rho) / LAB_ALPHA),
      ) / n;
    const estimate =
      indices.reduce((total, index) => total + (faces[index] - 3.5) / sd, 0) /
      n;
    const interval = luckInterval(faces, indices);
    expect(interval?.estimate).toBeCloseTo(estimate, 12);
    expect(interval?.upper).toBeCloseTo(estimate + half, 12);
    expect(interval?.lower).toBeCloseTo(estimate - half, 12);
  });

  it('keeps the given order of equal estimates when higher is better', () => {
    const entries = ['a', 'b'].map((item) => ({
      item,
      interval: { estimate: 0, lower: -1, upper: 1 },
    }));
    expect(
      rankWithUncertainty(entries, 'higher').ranked.map((entry) => entry.item),
    ).toEqual(['a', 'b']);
  });

  it('counts an interval that only touches the leader’s as a contender', () => {
    const upper = { estimate: 2, lower: 1, upper: 3 };
    const lower = { estimate: 0.5, lower: 0, upper: 1 };
    expect(
      rankWithUncertainty(
        [
          { item: 'upper', interval: upper },
          { item: 'lower', interval: lower },
        ],
        'higher',
      ).ranked[1].contender,
    ).toBe(true);
    expect(
      rankWithUncertainty(
        [
          { item: 'lower', interval: lower },
          { item: 'upper', interval: upper },
        ],
        'lower',
      ).ranked[1].contender,
    ).toBe(true);
  });
});

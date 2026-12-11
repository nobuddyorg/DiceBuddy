import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { goodnessOfFit } from '@/engine/chiSquare';
import { seededSource, type RandomSource } from '@/engine/random';

import { decide, PICK_MODES, pickOne, pickOrder, pickTeams } from './selection';

const seed = fc.integer({ min: 0, max: 2 ** 32 - 1 });
const players = fc.integer({ min: 1, max: 10 });

/** A strict significance level: with fixed seeds these tests are deterministic, and only a real bias fails them. */
const ALPHA = 0.001;

function counts(
  cells: number,
  runs: number,
  draw: (source: RandomSource) => number,
): number[] {
  const source = seededSource(20261210);
  const observed = new Array<number>(cells).fill(0);
  for (let run = 0; run < runs; run++) observed[draw(source)]++;
  return observed;
}

describe('pickOne', () => {
  it('always names one of the players', () => {
    fc.assert(
      fc.property(seed, fc.integer({ min: 1, max: 1000 }), (s, n) => {
        const index = pickOne(seededSource(s), n);
        expect(Number.isInteger(index)).toBe(true);
        expect(index).toBeGreaterThanOrEqual(0);
        expect(index).toBeLessThan(n);
      }),
    );
  });

  it.each([2, 3, 5, 7, 10])(
    'gives each of %i fingers the same chance (chi-square)',
    (n) => {
      const observed = counts(n, 20_000, (source) => pickOne(source, n));
      expect(goodnessOfFit(observed).pValue).toBeGreaterThan(ALPHA);
    },
  );

  it('throws the rejected draws away, so a source biased towards the top of its range does not bias the pick', () => {
    // 2³² − 1 lies above the largest multiple of 3 below 2³²: it must be rejected, not folded onto a finger.
    const draws = [2 ** 32 - 1, 2 ** 32 - 1, 4];
    const source: RandomSource = {
      name: 'fixed',
      nextUint32: () => draws.shift() ?? 0,
    };
    expect(pickOne(source, 3)).toBe(1);
    expect(draws).toEqual([]);
  });
});

describe('pickOrder', () => {
  it('is a permutation of all players', () => {
    fc.assert(
      fc.property(seed, players, (s, n) => {
        const order = pickOrder(seededSource(s), n);
        expect([...order].sort((a, b) => a - b)).toEqual(
          Array.from({ length: n }, (_, index) => index),
        );
      }),
    );
  });

  it('makes every order of three equally likely (chi-square over all 3! orders)', () => {
    const orders = ['012', '021', '102', '120', '201', '210'];
    const observed = counts(6, 30_000, (source) =>
      orders.indexOf(pickOrder(source, 3).join('')),
    );
    expect(goodnessOfFit(observed).pValue).toBeGreaterThan(ALPHA);
  });

  it('puts each player first equally often', () => {
    const observed = counts(6, 30_000, (source) => pickOrder(source, 6)[0]);
    expect(goodnessOfFit(observed).pValue).toBeGreaterThan(ALPHA);
  });

  it('rejects an empty table', () => {
    expect(() => pickOrder(seededSource(1), 0)).toThrow(RangeError);
    expect(() => pickOrder(seededSource(1), 2.5)).toThrow(RangeError);
    expect(() => pickOrder(seededSource(1), 0)).toThrow('n must be ≥ 1');
  });

  it('draws once per swap, n − 1 times in all', () => {
    let draws = 0;
    const counting: RandomSource = {
      name: 'counting',
      nextUint32: () => {
        draws++;
        return 0;
      },
    };
    pickOrder(counting, 5);
    expect(draws).toBe(4);
  });
});

describe('pickTeams', () => {
  it('balances the teams to within one player', () => {
    fc.assert(
      fc.property(
        seed,
        players,
        fc.integer({ min: 1, max: 4 }),
        (s, n, teams) => {
          const team = pickTeams(seededSource(s), n, teams);
          expect(team).toHaveLength(n);
          const sizes = new Array<number>(teams).fill(0);
          for (const t of team) {
            expect(t).toBeGreaterThanOrEqual(0);
            expect(t).toBeLessThan(teams);
            sizes[t]++;
          }
          expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(
            1,
          );
        },
      ),
    );
  });

  it('makes every split of four into two pairs equally likely', () => {
    // The six ways to put two of four players into the first team.
    const splits = ['0011', '0101', '0110', '1001', '1010', '1100'];
    const observed = counts(6, 30_000, (source) =>
      splits.indexOf(pickTeams(source, 4, 2).join('')),
    );
    expect(observed.every((count) => count > 0)).toBe(true);
    expect(goodnessOfFit(observed).pValue).toBeGreaterThan(ALPHA);
  });

  it('rejects zero teams', () => {
    expect(() => pickTeams(seededSource(1), 3, 0)).toThrow(RangeError);
    expect(() => pickTeams(seededSource(1), 3, 0)).toThrow('teams must be ≥ 1');
  });
});

describe('decide', () => {
  it('knows the three kinds of round', () => {
    expect(PICK_MODES).toEqual(['start', 'order', 'teams']);
  });

  it('names a start player and lists everyone once', () => {
    fc.assert(
      fc.property(seed, players, (s, n) => {
        const outcome = decide(seededSource(s), n, 'start');
        expect(outcome.mode).toBe('start');
        expect([...outcome.order].sort((a, b) => a - b)).toEqual(
          Array.from({ length: n }, (_, index) => index),
        );
        expect(outcome.teams).toBeUndefined();
      }),
    );
  });

  it('gives a full turn order in order mode', () => {
    const outcome = decide(seededSource(3), 5, 'order');
    expect(outcome.mode).toBe('order');
    expect(new Set(outcome.order).size).toBe(5);
  });

  it('never makes more teams than players', () => {
    fc.assert(
      fc.property(seed, players, fc.integer({ min: 2, max: 4 }), (s, n, t) => {
        const outcome = decide(seededSource(s), n, 'teams', t);
        expect(outcome.teams).toHaveLength(n);
        expect(new Set(outcome.teams).size).toBe(Math.min(n, t));
        // The players stay in their places; the teams say who is with whom.
        expect(outcome.order).toEqual(
          Array.from({ length: n }, (_, index) => index),
        );
      }),
    );
  });

  it('uses the same chance for the start player as pickOne', () => {
    const observed = counts(
      4,
      20_000,
      (source) => decide(source, 4, 'start').order[0],
    );
    expect(goodnessOfFit(observed).pValue).toBeGreaterThan(ALPHA);
  });
});

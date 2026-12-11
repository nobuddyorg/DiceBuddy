import { createHash } from 'node:crypto';

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { customDie, standardDie, type Pool } from '@/engine/dice';
import { rollOdds, type RollOdds } from '@/engine/odds';

import { SOUND_PACK_IDS, SOUND_PACKS, type BounceModel } from './packs';
import {
  bounceSeries,
  type Impact,
  cueNotes,
  densityLevel,
  HAPTIC_MAX_MS,
  HAPTIC_MAX_PULSES,
  hapticPattern,
  MAX_IMPACTS,
  MAX_VOICED_DICE,
  resultCue,
  rollPlan,
  VARIANTS,
} from './plan';
import { seeded } from './synth';

const bounceModel = fc.record<BounceModel>({
  restitution: fc.double({ min: 0.1, max: 0.9, noNaN: true }),
  firstGap: fc.double({ min: 0.02, max: 0.3, noNaN: true }),
  maxBounces: fc.integer({ min: 1, max: 12 }),
  minVelocity: fc.double({ min: 0.01, max: 0.5, noNaN: true }),
});
const packId = fc.constantFrom(...SOUND_PACK_IDS);
const seed = fc.integer({ min: 0, max: 2 ** 31 - 1 });

/** Rounded so the digest does not hang on the last bit. */
const digest = (values: Iterable<number | string>) =>
  createHash('sha256')
    .update(
      Array.from(values, (x) =>
        typeof x === 'number' ? x.toPrecision(8) : x,
      ).join(' '),
    )
    .digest('hex')
    .slice(0, 16);

/** A fixed sequence standing in for Math.random, repeating. */
function sequence(...values: number[]) {
  let index = 0;
  return () => values[index++ % values.length];
}

/** A surface hit, for the haptics. */
const hit = (time: number, velocity: number): Impact => ({
  time,
  die: 0,
  velocity,
  pan: 0,
  pitch: 1,
  contact: 'surface',
  variant: 0,
});

function expectClose(actual: readonly number[], expected: readonly number[]) {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 8));
}

describe('bounceSeries', () => {
  it('lands later each bounce, with shrinking gaps and falling speed, like a dropped die', () => {
    fc.assert(
      fc.property(
        bounceModel,
        fc.double({ min: 0.3, max: 1, noNaN: true }),
        seed,
        (model, start, s) => {
          const series = bounceSeries(model, start, seeded(s));
          expect(series.length).toBeGreaterThanOrEqual(1);
          expect(series.length).toBeLessThanOrEqual(model.maxBounces);
          expect(series[0]).toEqual({ time: 0, velocity: start });
          for (let i = 1; i < series.length; i++) {
            expect(series[i].time).toBeGreaterThan(series[i - 1].time);
            expect(series[i].velocity).toBeLessThan(series[i - 1].velocity);
            expect(series[i].velocity).toBeGreaterThanOrEqual(
              model.minVelocity,
            );
            if (i >= 2)
              expect(series[i].time - series[i - 1].time).toBeLessThan(
                series[i - 1].time - series[i - 2].time,
              );
          }
        },
      ),
    );
  });

  it('keeps restitution × 0.85–1.1 of the speed per bounce, the gap shrinking with it', () => {
    const model = {
      restitution: 0.5,
      firstGap: 0.1,
      maxBounces: 4,
      minVelocity: 0.05,
    };
    // A middling draw keeps exactly the restitution: half the speed, and half the gap, each time.
    const even = bounceSeries(model, 1, () => 0.6);
    expect(even.map((bounce) => bounce.velocity)).toEqual([
      1, 0.5, 0.25, 0.125,
    ]);
    expectClose(
      even.map((bounce) => bounce.time),
      [0, 0.1, 0.15, 0.175],
    );
    // The lowest draw keeps 0.85 of it, the highest 1.1.
    expectClose(
      bounceSeries(model, 1, () => 0).map((bounce) => bounce.velocity),
      [1, 0.425, 0.180625, 0.076765625],
    );
    expectClose(
      bounceSeries(model, 1, () => 0).map((bounce) => bounce.time),
      [0, 0.085, 0.121125, 0.13647813],
    );
    expectClose(
      bounceSeries({ ...model, restitution: 0.8 }, 1, () => 1).map(
        (bounce) => bounce.velocity,
      ),
      // 0.8 × 1.1 = 0.88; never more than 0.95 kept.
      [1, 0.88, 0.7744, 0.681472],
    );
    expectClose(
      bounceSeries({ ...model, restitution: 0.9 }, 1, () => 1).map(
        (bounce) => bounce.velocity,
      ),
      [1, 0.95, 0.9025, 0.857375],
    );
  });

  it('hears a bounce right at the slowest speed, not one below it', () => {
    const model = {
      restitution: 0.5,
      firstGap: 0.1,
      maxBounces: 10,
      minVelocity: 0.125,
    };
    expect(bounceSeries(model, 1, () => 0.6)).toHaveLength(4);
  });

  it('bounces longer on a lively surface than on a dead one', () => {
    const count = (restitution: number) =>
      bounceSeries(
        { restitution, firstGap: 0.1, maxBounces: 20, minVelocity: 0.05 },
        1,
        () => 0.5,
      ).length;
    expect(count(0.7)).toBeGreaterThan(count(0.3));
  });
});

describe('rollPlan', () => {
  it('stays within the voice cap, the stereo field and full speed, in time order', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100 }),
        packId,
        seed,
        (dice, id, s) => {
          const plan = rollPlan(dice, SOUND_PACKS[id], seeded(s));
          expect(plan.impacts.length).toBeLessThanOrEqual(MAX_IMPACTS);
          expect(plan.impacts.length > 0).toBe(dice > 0);
          for (const impact of plan.impacts) {
            expect(impact.pan).toBeGreaterThanOrEqual(-1);
            expect(impact.pan).toBeLessThanOrEqual(1);
            expect(impact.velocity).toBeGreaterThan(0);
            expect(impact.velocity).toBeLessThanOrEqual(1);
            expect(impact.time).toBeGreaterThanOrEqual(0);
            expect(impact.die).toBeLessThan(Math.min(dice, MAX_VOICED_DICE));
            expect(impact.variant).toBeGreaterThanOrEqual(0);
            expect(impact.variant).toBeLessThan(VARIANTS);
          }
          const times = plan.impacts.map((impact) => impact.time);
          expect(times).toEqual([...times].sort((a, b) => a - b));
          expect(plan.end).toBe(times.length ? times[times.length - 1] : 0);
        },
      ),
    );
  });

  it("keeps each die's own bounces rising in time and falling in speed", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 6 }),
        packId,
        seed,
        (dice, id, s) => {
          const plan = rollPlan(dice, SOUND_PACKS[id], seeded(s));
          for (let die = 0; die < dice; die++) {
            const own = plan.impacts.filter(
              (impact) => impact.die === die && impact.contact === 'surface',
            );
            expect(own.length).toBeGreaterThan(0);
            for (let i = 1; i < own.length; i++)
              expect(own[i].velocity).toBeLessThan(own[i - 1].velocity);
            // One die, one pitch.
            expect(new Set(own.map((impact) => impact.pitch)).size).toBe(1);
          }
        },
      ),
    );
  });

  it('pitches the dice apart within the pack spread', () => {
    const pack = SOUND_PACKS.wood;
    const plan = rollPlan(8, pack, seeded(3));
    for (const impact of plan.impacts) {
      expect(Math.abs(impact.pitch - 1)).toBeLessThanOrEqual(pack.spread);
    }
    expect(
      new Set(plan.impacts.map((impact) => impact.pitch)).size,
    ).toBeGreaterThan(1);
  });

  it('gets denser and quieter per voice with more dice, and lets them knock into each other', () => {
    const rate = (dice: number) => {
      let total = 0;
      for (let s = 0; s < 20; s++) {
        const plan = rollPlan(dice, SOUND_PACKS.wood, seeded(s));
        total += plan.impacts.length / Math.max(plan.end, 0.05);
      }
      return total / 20;
    };
    expect(rate(8)).toBeGreaterThan(rate(1) * 2);
    expect(densityLevel(10)).toBeLessThan(densityLevel(1));
    expect(densityLevel(1)).toBe(1);
    expect(
      rollPlan(1, SOUND_PACKS.wood, seeded(1)).impacts.some(
        (impact) => impact.contact === 'die',
      ),
    ).toBe(false);
    expect(
      rollPlan(4, SOUND_PACKS.wood, seeded(1)).impacts.some(
        (impact) => impact.contact === 'die',
      ),
    ).toBe(true);
  });

  it('drops the softest impacts first when it has to cap', () => {
    const plan = rollPlan(100, SOUND_PACKS.glass, seeded(9));
    expect(plan.impacts).toHaveLength(MAX_IMPACTS);
    expect(
      Math.max(...plan.impacts.map((impact) => impact.velocity)),
    ).toBeGreaterThan(0.7);
    // Every die's first, hardest hit is kept, though the first dice alone bounce more than the cap.
    for (let die = 0; die < MAX_VOICED_DICE; die++)
      expect(
        plan.impacts.some(
          (impact) => impact.die === die && impact.velocity >= 0.75,
        ),
      ).toBe(true);
    expect(
      Math.min(...plan.impacts.map((impact) => impact.velocity)),
    ).toBeGreaterThan(0.2);
  });

  it('keeps the throw order of dice landing at the same moment', () => {
    // Every draw 0 but the second die's speed: seven dice, four bounces each and four knocks, exactly the cap.
    let calls = 0;
    const random = () => (calls++ === 16 ? 0.999 : 0);
    const plan = rollPlan(7, SOUND_PACKS.glass, random);
    expect(plan.impacts).toHaveLength(MAX_IMPACTS);
    const landing = plan.impacts.filter((impact) => impact.time === 0);
    expect(landing.map((impact) => impact.die)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(landing[1].velocity).toBeGreaterThan(landing[0].velocity);
  });

  it('plans the same clatter as before, for any pack, handful and draw', () => {
    const values: (number | string)[] = [];
    for (const id of SOUND_PACK_IDS)
      for (const dice of [1, 2, 3, 6, 10, 40])
        for (const s of [1, 2, 3]) {
          const plan = rollPlan(dice, SOUND_PACKS[id], seeded(s));
          values.push(plan.level, plan.end, plan.impacts.length);
          for (const impact of plan.impacts)
            values.push(
              impact.time,
              impact.die,
              impact.velocity,
              impact.pan,
              impact.pitch,
              impact.contact,
              impact.variant,
            );
          values.push(...hapticPattern(plan.impacts), '|');
        }
    expect(digest(values)).toBe('a7e13a34bcd06ec6');
  });

  it('throws two dice as worked out by hand', () => {
    // Felt, draws alternating 0.25 and 0.75. Two dice: a 49 ms window to land in, 0.3 of the stereo field each side.
    const plan = rollPlan(2.7, SOUND_PACKS.felt, sequence(0.25, 0.75));
    const near = (value: number): unknown => expect.closeTo(value, 12);
    const impact = (
      time: number,
      die: number,
      velocity: number,
      pan: number,
      pitch: number,
      contact: 'surface' | 'die',
      variant: number,
    ) => ({
      time: near(time),
      die,
      velocity: near(velocity),
      pan: near(pan),
      pitch: near(pitch),
      contact,
      variant,
    });
    const window = 0.02 + 0.1 * (1 - Math.SQRT1_2);
    // Die 0 lands at once at 0.75 + 0.25 × 0.75 and keeps 0.32 × (0.85 + 0.25 × 0.25) of it; its next bounce is too soft.
    const second0 = 0.9375 * 0.32 * 0.9125;
    // Die 1 leaves the hand a quarter into the window, at 0.8125, and keeps 0.32 × 1.0375.
    const second1 = 0.8125 * 0.32 * 1.0375;
    const end = window * 0.25 + (0.07 * second1) / 0.32;
    expect(plan).toEqual({
      impacts: [
        impact(0, 0, 0.9375, 0.15, 0.975, 'surface', 0),
        impact(window * 0.25, 1, 0.8125, -0.15, 1.025, 'surface', 2),
        // One knock, die 1 into die 0, early in the clatter.
        impact(0.01 + end * 0.6 * 0.25, 1, 0.425, -0.12, 0.975, 'die', 2),
        // Each die rolls on by its drift (∓0.075) as it settles.
        impact((0.07 * second0) / 0.32, 0, second0, 0.075, 0.975, 'surface', 2),
        impact(end, 1, second1, -0.075, 1.025, 'surface', 0),
      ],
      level: near(1 / 1.12),
      end: near(end),
    });
  });

  it('shares the headroom out among the voiced dice', () => {
    expect(densityLevel(1)).toBe(1);
    expect(densityLevel(0)).toBe(1);
    expect(densityLevel(2)).toBeCloseTo(1 / 1.12, 12);
    expect(densityLevel(10)).toBeCloseTo(1 / 2.08, 12);
    expect(rollPlan(30, SOUND_PACKS.wood, seeded(1)).level).toBe(
      densityLevel(MAX_VOICED_DICE),
    );
  });

  it('spreads more dice wider across the stereo field', () => {
    const spread = (dice: number) => {
      let widest = 0;
      for (let s = 0; s < 20; s++)
        for (const impact of rollPlan(dice, SOUND_PACKS.wood, seeded(s))
          .impacts)
          widest = Math.max(widest, Math.abs(impact.pan));
      return widest;
    };
    expect(spread(8)).toBeGreaterThan(spread(1));
  });
});

describe('hapticPattern', () => {
  it('is a short, valid pulse–pause pattern for any roll', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100 }),
        packId,
        seed,
        (dice, id, s) => {
          const pattern = hapticPattern(
            rollPlan(dice, SOUND_PACKS[id], seeded(s)).impacts,
          );
          expect(pattern.length % 2).toBe(1);
          expect(pattern.every((ms) => Number.isInteger(ms) && ms > 0)).toBe(
            true,
          );
          expect((pattern.length + 1) / 2).toBeLessThanOrEqual(
            HAPTIC_MAX_PULSES,
          );
          expect(pattern.reduce((sum, ms) => sum + ms, 0)).toBeLessThanOrEqual(
            HAPTIC_MAX_MS,
          );
          for (let i = 1; i < pattern.length; i += 2)
            expect(pattern[i]).toBeGreaterThanOrEqual(20);
        },
      ),
    );
  });

  it('taps harder for the first hit than for the settling ones, and follows the bounces', () => {
    const impacts = rollPlan(1, SOUND_PACKS.glass, () => 0.5).impacts;
    const pattern = hapticPattern(impacts);
    expect(pattern.length).toBeGreaterThanOrEqual(3);
    expect(pattern[0]).toBeGreaterThan(pattern[pattern.length - 1]);
  });

  it('is empty without impacts', () => {
    expect(hapticPattern([])).toEqual([]);
  });

  it('taps from 0.15 up, only for hits on the surface', () => {
    expect(hapticPattern([hit(0, 0.15), hit(0.1, 0.1499)])).toEqual([10]);
    expect(
      hapticPattern([{ ...hit(0, 1), contact: 'die' }, hit(0.1, 0.5)]),
    ).toEqual([15]);
  });

  it('pulses 8 ms plus 14 ms at full speed, and pauses until the next hit', () => {
    expect(hapticPattern([hit(0.1, 1), hit(0.2, 0.5), hit(0.3, 0)])).toEqual([
      22, 78, 15,
    ]);
  });

  it('merges a hit less than 20 ms after the last pulse, not one 20 ms after it', () => {
    // The first pulse (22 ms) ends at 22 ms.
    expect(hapticPattern([hit(0, 1), hit(0.041, 1)])).toEqual([22]);
    expect(hapticPattern([hit(0, 1), hit(0.042, 1)])).toEqual([22, 20, 22]);
  });

  it('stops at six pulses', () => {
    const hits = Array.from({ length: 10 }, (_, i) => hit(i * 0.05, 0.5));
    expect(hapticPattern(hits)).toEqual([
      15, 35, 15, 35, 15, 35, 15, 35, 15, 35, 15,
    ]);
  });

  it('stops before a pulse that would run past 600 ms, and keeps one that ends right on it', () => {
    expect(hapticPattern([hit(0, 1), hit(0.578, 1)])).toEqual([22, 556, 22]);
    expect(hapticPattern([hit(0, 1), hit(0.579, 1)])).toEqual([22]);
  });
});

describe('resultCue', () => {
  const d6: Pool = { entries: [{ die: standardDie(6), count: 1 }] };
  const threeD6: Pool = { entries: [{ die: standardDie(6), count: 3 }] };
  const coin: Pool = { entries: [{ die: standardDie(2), count: 1 }] };

  it('marks the highest and lowest total', () => {
    expect(resultCue(rollOdds(d6, [6]))).toBe('max');
    expect(resultCue(rollOdds(d6, [1]))).toBe('min');
    expect(resultCue(rollOdds(threeD6, [6, 6, 6]))).toBe('max');
  });

  it('marks a rare total in either tail, and says nothing for an ordinary one', () => {
    expect(resultCue(rollOdds(threeD6, [1, 1, 2]))).toBe('rare');
    expect(resultCue(rollOdds(threeD6, [6, 6, 5]))).toBe('rare');
    expect(resultCue(rollOdds(threeD6, [3, 4, 3]))).toBeUndefined();
    expect(resultCue(rollOdds(d6, [3]))).toBeUndefined();
  });

  it('gives a coin flip no cue: every other flip would chime', () => {
    expect(resultCue(rollOdds(coin, [2]))).toBeUndefined();
    expect(resultCue(rollOdds(coin, [1]))).toBeUndefined();
  });

  it('marks a rare symbol count', () => {
    const symbols: Pool = {
      entries: [
        {
          die: customDie(['hit', 'miss', 'miss', 'miss', 'miss', 'miss']),
          count: 4,
        },
      ],
    };
    expect(resultCue(rollOdds(symbols, ['hit', 'hit', 'hit', 'hit']))).toBe(
      'rare',
    );
    expect(
      resultCue(rollOdds(symbols, ['hit', 'miss', 'miss', 'miss'])),
    ).toBeUndefined();
  });

  it('draws the lines at even odds and at the extremes exactly', () => {
    const sum = (
      exactly: number,
      atLeast: number,
      atMost: number,
    ): RollOdds => ({
      kind: 'sum',
      total: { value: 0, exactly, atLeast, atMost },
    });
    const evenish = 0.5 - 1e-12;
    // Right at even odds: no top or bottom cue, and not rare either.
    expect(resultCue(sum(evenish, evenish, 0.9))).toBeUndefined();
    // Within rounding of the extremes still counts as one.
    expect(resultCue(sum(0.25, 0.25 + 1e-12, 0.9))).toBe('max');
    expect(resultCue(sum(0.25, 0.9, 0.25 + 1e-12))).toBe('min');
  });

  it('marks a roll with any rare symbol count', () => {
    const symbol = (label: string, atLeast: number) => ({
      label,
      value: 1,
      exactly: 0.01,
      atLeast,
      atMost: 0.99,
    });
    expect(
      resultCue({
        kind: 'symbols',
        symbols: [symbol('hit', 0.5), symbol('crit', 0.01)],
      }),
    ).toBe('rare');
  });

  it('has notes for each cue, rising for the top and falling for the bottom', () => {
    const max = cueNotes('max');
    const min = cueNotes('min');
    expect(max[1].frequency).toBeGreaterThan(max[0].frequency);
    expect(min[1].frequency).toBeLessThan(min[0].frequency);
    expect(cueNotes('rare').length).toBeGreaterThan(2);
  });
});

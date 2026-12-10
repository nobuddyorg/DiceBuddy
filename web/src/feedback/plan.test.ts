import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { customDie, standardDie, type Pool } from '@/engine/dice';
import { rollOdds } from '@/engine/odds';

import { SOUND_PACK_IDS, SOUND_PACKS, type BounceModel } from './packs';
import {
  bounceSeries,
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

  it('has notes for each cue, rising for the top and falling for the bottom', () => {
    const max = cueNotes('max');
    const min = cueNotes('min');
    expect(max[1].frequency).toBeGreaterThan(max[0].frequency);
    expect(min[1].frequency).toBeLessThan(min[0].frequency);
    expect(cueNotes('rare').length).toBeGreaterThan(2);
  });
});

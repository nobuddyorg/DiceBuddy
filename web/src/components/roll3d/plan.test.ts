import { describe, expect, it } from 'vitest';

import { customDie, standardDie, type Die, type Pool } from '@/engine/dice';
import type { DieOutcome } from '@/storage/schema';

import {
  bodiesFor,
  MAX_BODIES,
  percentileSlots,
  percentileValue,
  planThrow,
  solidFor,
  TENS_LABELS,
} from './plan';

const pool = (...entries: [Die, number][]): Pool => ({
  entries: entries.map(([die, count]) => ({ die, count })),
});

/** Outcomes for every die of `p`: each shows its first face. */
const firstFaces = (p: Pool): DieOutcome[] =>
  p.entries.flatMap((entry) =>
    Array.from({ length: entry.count }, () => ({
      dieId: entry.die.id,
      faceIndex: 0,
      face: entry.die.faces[0],
    })),
  );

describe('the solid a die is thrown as', () => {
  it('is the matching polyhedron, or one that carries the faces evenly', () => {
    expect([1, 2, 3, 4, 5, 6, 8, 10, 12, 20].map(solidFor)).toEqual([
      'd6',
      'd6',
      'd6',
      'd4',
      'd10',
      'd6',
      'd8',
      'd10',
      'd12',
      'd20',
    ]);
  });

  it('is none for face counts no common die carries', () => {
    for (const faces of [7, 9, 11, 13, 30, 1000])
      expect(solidFor(faces)).toBeUndefined();
    expect(bodiesFor(standardDie(7))).toBe(0);
  });

  it('is a pair of d10 for a percentile die', () => {
    expect(bodiesFor(standardDie(100))).toBe(2);
  });
});

describe('the percentile pair', () => {
  it('reads every value from 1 to 100, 00 and 0 being 100', () => {
    for (let value = 1; value <= 100; value++) {
      const [tens, units] = percentileSlots(value);
      expect(tens).toBeGreaterThanOrEqual(0);
      expect(tens).toBeLessThan(10);
      expect(percentileValue(tens, units)).toBe(value);
    }
    expect(percentileSlots(100)).toEqual([0, 0]);
    expect(percentileSlots(7)).toEqual([0, 7]);
    expect(percentileSlots(70)).toEqual([7, 0]);
  });
});

describe('planning a throw', () => {
  it('throws every die of a small pool, in order, showing its rolled face', () => {
    const d6 = standardDie(6);
    const d20 = standardDie(20);
    const p = pool([d6, 2], [d20, 1]);
    const plan = planThrow(p, [
      { dieId: 'd6', faceIndex: 2, face: 3 },
      { dieId: 'd6', faceIndex: 5, face: 6 },
      { dieId: 'd20', faceIndex: 19, face: 20 },
    ])!;
    expect(plan.omitted).toBe(0);
    expect(plan.hidden).toBe(false);
    expect(
      plan.bodies.map((body) => [body.shape, body.slot, body.pips]),
    ).toEqual([
      ['d6', 2, true],
      ['d6', 5, true],
      ['d20', 19, false],
    ]);
    // The highest face of a standard die is drawn in the accent.
    expect(plan.bodies[2].highlight).toEqual([19]);
    expect(plan.bodies[2].labels[19]).toBe('20');
  });

  it('caps a big pool at the budget with a handful of every kind', () => {
    const p = pool(
      [standardDie(6), 5],
      [standardDie(100), 22],
      [standardDie(20), 20],
    );
    const plan = planThrow(p, firstFaces(p))!;
    const solids = plan.bodies.length;
    expect(solids).toBeLessThanOrEqual(MAX_BODIES);
    const kinds = (shape: string) =>
      plan.bodies.filter((b) => b.shape === shape).length;
    expect(kinds('d6')).toBeGreaterThan(0);
    expect(kinds('d10')).toBeGreaterThan(0);
    expect(kinds('d20')).toBeGreaterThan(0);
    const shown = kinds('d6') + kinds('d10') / 2 + kinds('d20');
    expect(plan.omitted).toBe(47 - shown);
  });

  it('never splits a percentile pair, even at the edge of the budget', () => {
    const p = pool([standardDie(100), 3]);
    const plan = planThrow(p, firstFaces(p), { budget: 5 })!;
    expect(plan.bodies).toHaveLength(4);
    expect(plan.bodies.map((body) => body.tens)).toEqual([
      true,
      false,
      true,
      false,
    ]);
    expect(plan.omitted).toBe(1);
  });

  it('leaves out dice no solid can show, and plans nothing when none can', () => {
    const p = pool([standardDie(7), 2], [standardDie(6), 1]);
    const plan = planThrow(p, firstFaces(p))!;
    expect(plan.bodies).toHaveLength(1);
    expect(plan.omitted).toBe(2);
    expect(planThrow(pool([standardDie(7), 3]), null)).toBeNull();
  });

  it('labels custom and named dice with their own faces and colour', () => {
    const symbols = customDie(['★', '☐', '☐', '★', '☐', '☐']);
    const named: Die = {
      id: 'named:red',
      name: 'Red',
      faces: [1, 2, 3, 4, 5, 6, 7, 8],
    };
    const p = pool([symbols, 1], [named, 1]);
    const plan = planThrow(p, firstFaces(p), {
      colourOf: (id) => (id === 'named:red' ? '#cc0000' : undefined),
    })!;
    expect(plan.bodies[0]).toMatchObject({
      shape: 'd6',
      pips: false,
      highlight: [],
    });
    expect(plan.bodies[0].labels).toEqual(['★', '☐', '☐', '★', '☐', '☐']);
    expect(plan.bodies[1]).toMatchObject({
      shape: 'd8',
      colour: '#cc0000',
      pips: false,
    });
  });

  it('keeps every value of a hidden roll out of the plan', () => {
    const p = pool(
      [standardDie(6), 2],
      [standardDie(100), 1],
      [standardDie(20), 1],
    );
    const plan = planThrow(p, null)!;
    expect(plan.hidden).toBe(true);
    for (const body of plan.bodies) {
      expect(body.slot).toBeUndefined();
      expect(new Set(body.labels)).toEqual(new Set(['?']));
      expect(body.pips).toBe(false);
      expect(body.highlight).toEqual([]);
    }
  });
});

describe('the details of a plan', () => {
  it('labels the tens die 00 to 90', () => {
    expect(TENS_LABELS).toEqual([
      '00',
      '10',
      '20',
      '30',
      '40',
      '50',
      '60',
      '70',
      '80',
      '90',
    ]);
  });

  it('shows a d3 on a d6, the copy of the face picked by the random draw', () => {
    const d3 = standardDie(3);
    for (const [r, slot] of [
      [0, 1],
      [0.49, 1],
      [0.5, 4],
      [0.99, 4],
    ]) {
      const plan = planThrow(
        pool([d3, 1]),
        [{ dieId: d3.id, faceIndex: 1, face: 2 }],
        { random: () => r },
      )!;
      expect({ r, body: plan.bodies[0] }).toEqual({
        r,
        body: {
          shape: 'd6',
          labels: ['1', '2', '3', '1', '2', '3'],
          slot,
          // The highest face of a d3 is on two sides of its d6: neither is the accent.
          pips: false,
          highlight: [],
          tens: false,
          colour: undefined,
        },
      });
    }
  });

  it('fills the budget to the last solid', () => {
    const p = pool([standardDie(6), 3]);
    const plan = planThrow(p, firstFaces(p), { budget: 2 })!;
    expect(plan.bodies).toHaveLength(2);
    expect(plan.omitted).toBe(1);
  });
});

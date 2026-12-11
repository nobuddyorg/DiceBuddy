// What the 3D roll throws for a roll that has already been decided: which dice, as which solid, showing which label.
// The values come from the roll record only; nothing here (or in the animation) ever decides one. A hidden roll is
// planned from its pool alone, so its values never reach the 3D layer.

import { isStandardDie, type Die, type Pool } from '@/engine/dice';
import type { DieOutcome } from '@/storage/schema';

import { SLOTS, type Shape } from './shapes';

/** At most this many solids at once: enough to feel like a handful, few enough for a mid-range phone. */
export const MAX_BODIES = 12;

/** One solid on the table. */
export interface Body {
  readonly shape: Shape;
  /** The text on each slot (face, or corner of a d4); '?' everywhere on a hidden roll. */
  readonly labels: readonly string[];
  /** The slot that ends on top; undefined on a hidden roll, whose dice land any way at all. */
  readonly slot?: number;
  /** A standard d6 shows pips instead of numbers. */
  readonly pips: boolean;
  /** Slots drawn in the accent colour: a standard die's highest face. */
  readonly highlight: readonly number[];
  /** The tens die of a percentile pair is drawn in the accent variant of the skin. */
  readonly tens: boolean;
  /** A named die's colour. */
  readonly colour?: string;
}

export interface ThrowPlan {
  readonly bodies: readonly Body[];
  /** Dice of the roll that are not on the table: beyond the budget, or with no solid to show them. */
  readonly omitted: number;
  readonly hidden: boolean;
}

/** The solid a die is thrown as, or undefined when no common solid carries its faces evenly. */
export function solidFor(faces: number): Shape | undefined {
  if (faces <= 3) return 'd6';
  if (faces === 5) return 'd10';
  return (['d4', 'd6', 'd8', 'd10', 'd12', 'd20'] as const).find(
    (shape) => SLOTS[shape] === faces,
  );
}

/** The percentile pair's labels: tens 00–90 and units 0–9. */
export const TENS_LABELS = Array.from({ length: 10 }, (_, i) =>
  String(i * 10).padStart(2, '0'),
);
export const UNITS_LABELS = Array.from({ length: 10 }, (_, i) => String(i));

/** The slots of the tens and the units die that read `value` (1–100): 00 and 0 read 100. */
export function percentileSlots(value: number): [number, number] {
  return [Math.floor((value % 100) / 10), value % 10];
}

/** What the tens and units die read together. */
export function percentileValue(tens: number, units: number): number {
  return tens * 10 + units || 100;
}

const isPercentile = (die: Die) =>
  isStandardDie(die) && die.faces.length === 100;

/** How many solids a die needs: two for a percentile die, none when it cannot be shown. */
export function bodiesFor(die: Die): number {
  if (isPercentile(die)) return 2;
  return solidFor(die.faces.length) ? 1 : 0;
}

/** The solids for one die; `outcome` undefined on a hidden roll. */
function diceBodies(
  die: Die,
  outcome: DieOutcome | undefined,
  hidden: boolean,
  colour: string | undefined,
  random: () => number,
): Body[] {
  if (isPercentile(die)) {
    const [tens, units] = outcome ? percentileSlots(Number(outcome.face)) : [];
    const mask = (labels: string[]) =>
      hidden ? labels.map(() => '?') : labels;
    return [
      {
        shape: 'd10',
        labels: mask(TENS_LABELS),
        slot: tens,
        pips: false,
        highlight: [],
        tens: true,
        colour,
      },
      {
        shape: 'd10',
        labels: mask(UNITS_LABELS),
        slot: units,
        pips: false,
        highlight: [],
        tens: false,
        colour,
      },
    ];
  }
  const shape = solidFor(die.faces.length)!;
  const slots = SLOTS[shape];
  const faces = die.faces.length;
  const labels = Array.from({ length: slots }, (_, slot) =>
    hidden ? '?' : String(die.faces[slot % faces]),
  );
  const standard = isStandardDie(die);
  // A solid with more slots than the die has faces repeats them (a d3 is a d6 with 1–3 twice); any copy will do.
  const slot =
    outcome === undefined
      ? undefined
      : outcome.faceIndex + faces * Math.floor(random() * (slots / faces));
  return [
    {
      shape,
      labels,
      slot,
      pips: standard && faces === 6 && !hidden,
      highlight: standard && !hidden && faces === slots ? [slots - 1] : [],
      tens: false,
      colour,
    },
  ];
}

/**
 * The solids for a roll: every die when they fit the budget, otherwise a representative handful of each kind, taken
 * in turn. `outcomes` is null for a hidden roll. `random` only varies which copy of a repeated face shows.
 */
export function planThrow(
  pool: Pool,
  outcomes: readonly DieOutcome[] | null,
  options: {
    colourOf?: (dieId: string) => string | undefined;
    random?: () => number;
    budget?: number;
  } = {},
): ThrowPlan | null {
  const random = options.random ?? Math.random;
  const budget = options.budget ?? MAX_BODIES;
  const hidden = outcomes === null;
  // Each kind's dice with their place in the roll, so a die's outcome is found by index.
  let index = 0;
  const kinds = pool.entries.map((entry) => {
    const first = index;
    index += entry.count;
    return { die: entry.die, first, count: entry.count, taken: 0 };
  });
  const total = index;

  // Round-robin over the kinds that can be shown: one die of each, then another of each, while the budget lasts.
  let used = 0;
  let progress = true;
  while (progress) {
    progress = false;
    for (const kind of kinds) {
      const cost = bodiesFor(kind.die);
      if (cost === 0 || kind.taken >= kind.count || used + cost > budget)
        continue;
      kind.taken++;
      used += cost;
      progress = true;
    }
  }

  const bodies = kinds.flatMap((kind) =>
    Array.from({ length: kind.taken }, (_, k) =>
      diceBodies(
        kind.die,
        hidden ? undefined : outcomes[kind.first + k],
        hidden,
        options.colourOf?.(kind.die.id),
        random,
      ),
    ).flat(),
  );
  if (bodies.length === 0) return null;
  const shown = kinds.reduce((sum, kind) => sum + kind.taken, 0);
  return { bodies, omitted: total - shown, hidden };
}

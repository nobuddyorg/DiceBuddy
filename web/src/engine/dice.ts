/** A face is an integer (it has a value and can be summed) or a symbol label (it can only be counted). */
export type Face = number | string;

/** A die is a list of faces, each equally likely; `id` names where it came from so results can reference it. */
export interface Die {
  readonly id: string;
  readonly faces: readonly Face[];
  /** Set for named dice (the red d20); standard and ad-hoc dice are named by their notation. */
  readonly name?: string;
}

/** A pool is what is rolled at once: one entry per kind of die, with how many of it. */
export interface PoolEntry {
  readonly die: Die;
  readonly count: number;
  /**
   * Set when these dice are taken away from the total, as the d4 of `1d20-1d4`; left out when they are added. The dice
   * still show their own faces: only the total counts them negative. Only numeric dice are ever taken away.
   */
  readonly negative?: true;
}

export interface Pool {
  readonly entries: readonly PoolEntry[];
  /**
   * A flat number added to the dice's total, as in `2d10+1` or `1d20-2`; left out when there is none. Only a numeric
   * pool has one: symbol dice have no total to add it to. It moves the total, never what a die shows.
   */
  readonly modifier?: number;
}

export const STANDARD_SIDES = [4, 6, 8, 10, 12, 20] as const;

/** The upper bound on sides and dice the builder accepts; keeps every distribution small enough to compute at once. */
export const MAX_SIDES = 1000;
export const MAX_DICE = 100;
export const MAX_FACES = 100;
/** The largest flat modifier, up or down: far beyond any roll's, and keeps the totals' range small. */
export const MAX_MODIFIER = 1000;
/** The largest number on a face, up or down: every total of a full pool stays an exact integer. */
export const MAX_FACE_VALUE = 1_000_000;
/**
 * How many totals apart a pool's lowest and highest total may lie: as far as 100d1000's. A custom die's faces can lie
 * much further apart than a standard die's (`d[1,1000000]`), and the exact distribution has an entry for every total
 * in between, so past this a pool would take the page's memory and minutes to work out.
 */
export const MAX_SPAN = MAX_DICE * (MAX_SIDES - 1);

export function isNumericFace(face: Face): face is number {
  return typeof face === 'number';
}

/** A standard die dN with faces 1..N; its id is stable (`d6`), so results from different sessions line up. */
export function standardDie(sides: number): Die {
  if (!Number.isInteger(sides) || sides < 1 || sides > MAX_SIDES) {
    throw new RangeError(`a standard die has 1 to ${MAX_SIDES} sides`);
  }
  return {
    id: `d${sides}`,
    faces: Array.from({ length: sides }, (_, index) => index + 1),
  };
}

/** A die with freely chosen faces; the id is derived from the faces, so the same faces always give the same id. */
export function customDie(faces: readonly Face[]): Die {
  if (faces.length === 0) throw new RangeError('a die needs at least one face');
  return { id: `custom:${faceList(faces)}`, faces: [...faces] };
}

/** The faces in notation form: `[1,1,2]` or `[★,☐]`. */
export function faceList(faces: readonly Face[]): string {
  return `[${faces.map(String).join(',')}]`;
}

/** Whether a die is the standard die with faces 1..N. */
export function isStandardDie(die: Die): boolean {
  return /^d\d+$/.test(die.id);
}

export function isNumericDie(die: Die): boolean {
  return die.faces.every(isNumericFace);
}

export function isNumericPool(pool: Pool): boolean {
  return pool.entries.every((entry) => isNumericDie(entry.die));
}

/** The pool's flat modifier: 0 when it has none. */
export function poolModifier(pool: Pool): number {
  return pool.modifier ?? 0;
}

/** The pool with this modifier, or without one when it is 0, so a pool reads the same however it was built. */
export function withModifier(pool: Pool, modifier: number): Pool {
  return modifier === 0
    ? { entries: pool.entries }
    : { entries: pool.entries, modifier };
}

/** A modifier as it is written after the dice: `+1`, `-2`, nothing for 0. */
export function formatModifier(modifier: number): string {
  if (modifier === 0) return '';
  // Stryker disable next-line EqualityOperator: modifier is never 0 here (returned above), so > 0 and >= 0 agree.
  return modifier > 0 ? `+${modifier}` : `${modifier}`;
}

export function diceCount(pool: Pool): number {
  return pool.entries.reduce((total, entry) => total + entry.count, 0);
}

/** How far apart the pool's lowest and highest total lie: each numeric die's highest face less its lowest, per die. */
export function poolSpan(pool: Pool): number {
  return pool.entries.reduce((span, entry) => {
    const values = entry.die.faces.filter(isNumericFace);
    return values.length === 0
      ? span
      : span + entry.count * (Math.max(...values) - Math.min(...values));
  }, 0);
}

/** +1 for dice added to the total, -1 for dice taken away from it. */
export function entrySign(entry: PoolEntry): 1 | -1 {
  return entry.negative ? -1 : 1;
}

/** Whether the pool takes any dice away (`1d20-1d4`). */
export function hasNegativeDice(pool: Pool): boolean {
  return pool.entries.some((entry) => entry.negative);
}

/** The sign of every die of the pool in order, one element per physical die, alongside expandPool. */
export function poolSigns(pool: Pool): (1 | -1)[] {
  return pool.entries.flatMap((entry) =>
    Array.from({ length: entry.count }, () => entrySign(entry)),
  );
}

/** Every die of the pool in order, one element per physical die. */
export function expandPool(pool: Pool): Die[] {
  return pool.entries.flatMap((entry) =>
    Array.from({ length: entry.count }, () => entry.die),
  );
}

/** Every distinct symbol any die of the pool shows, in first-seen order. */
export function poolSymbols(pool: Pool): string[] {
  const symbols = new Set<string>();
  for (const entry of pool.entries) {
    for (const face of entry.die.faces) {
      if (!isNumericFace(face)) symbols.add(face);
    }
  }
  return [...symbols];
}

/** Every distinct numeric face any die of the pool shows, ascending. */
export function poolNumericFaces(pool: Pool): number[] {
  const values = new Set<number>();
  for (const entry of pool.entries) {
    for (const face of entry.die.faces) {
      if (isNumericFace(face)) values.add(face);
    }
  }
  return [...values].sort((a, b) => a - b);
}

/**
 * Merges entries of the same die and sign, drops empty ones, keeps first-seen order and the modifier. A die added and
 * the same die taken away stay two entries: `1d6-1d6` is not nothing, it runs from -5 to 5.
 */
export function normalizePool(pool: Pool): Pool {
  const merged = new Map<string, PoolEntry>();
  for (const entry of pool.entries) {
    if (entry.count <= 0) continue;
    const key = `${entrySign(entry)}${entry.die.id}`;
    const existing = merged.get(key);
    merged.set(key, {
      die: existing?.die ?? entry.die,
      count: (existing?.count ?? 0) + entry.count,
      ...(entry.negative ? { negative: true } : {}),
    });
  }
  return withModifier({ entries: [...merged.values()] }, poolModifier(pool));
}

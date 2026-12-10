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
}

export interface Pool {
  readonly entries: readonly PoolEntry[];
}

export const STANDARD_SIDES = [4, 6, 8, 10, 12, 20] as const;

/** The upper bound on sides and dice the builder accepts; keeps every distribution small enough to compute at once. */
export const MAX_SIDES = 1000;
export const MAX_DICE = 100;
export const MAX_FACES = 100;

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

export function diceCount(pool: Pool): number {
  return pool.entries.reduce((total, entry) => total + entry.count, 0);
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

/** Merges entries of the same die, drops empty ones, keeps first-seen order. */
export function normalizePool(pool: Pool): Pool {
  const merged = new Map<string, PoolEntry>();
  for (const entry of pool.entries) {
    if (entry.count <= 0) continue;
    const existing = merged.get(entry.die.id);
    merged.set(entry.die.id, {
      die: existing?.die ?? entry.die,
      count: (existing?.count ?? 0) + entry.count,
    });
  }
  return { entries: [...merged.values()] };
}

import { standardDie, type Die, type Pool } from '@/engine/dice';
import type { DieResult } from '@/engine/random';

/** The camera reads pip d6 faces: a die it can enter results for shows 1 to 6, each on one face. */
export function readsAsD6(die: Die): boolean {
  return (
    die.faces.length === 6 &&
    [1, 2, 3, 4, 5, 6].every((value) => die.faces.indexOf(value) >= 0)
  );
}

/** Values read from the camera as a roll of that many d6, in the order they were read (left to right). */
export function cameraRoll(values: readonly number[]): {
  pool: Pool;
  results: DieResult[];
} {
  const d6 = standardDie(6);
  return {
    pool: { entries: [{ die: d6, count: values.length }] },
    results: values.map((value) => ({
      die: d6,
      faceIndex: value - 1,
      face: value,
    })),
  };
}

/** The next value a tap on a read die gives: 1 to 6 and round again; a die that was not read starts at 1. */
export function nextValue(value: number | undefined): number {
  return value === undefined || value >= 6 ? 1 : value + 1;
}

// The dice forge: standard dice re-made with the same average but more or less risk, ready-made decision dice, how a
// die's average and spread compare with the standard die of its size, and the face list as the editor's fields.

import { isNumericFace, type Face } from './dice';

/** The ways a standard die is re-made, calmest first. Each keeps the die's number of faces and its exact average. */
export const TWISTS = ['steady', 'extremes', 'swing', 'jackpot'] as const;
export type Twist = (typeof TWISTS)[number];

/**
 * The faces of a standard die with an even number of sides, re-made with the same sum and so the same average:
 * - steady: only the two middle faces (d6: 3,3,3,4,4,4);
 * - extremes: only the lowest and the highest (d6: 1,1,1,6,6,6);
 * - swing: the lower half moved down and the upper half up by a third of the sides (d6: -1,0,1,6,7,8);
 * - jackpot: all of it on one face (d6: 0,0,0,0,0,21).
 */
export function twistFaces(twist: Twist, sides: number): number[] {
  if (!Number.isInteger(sides) || sides < 4 || sides % 2 !== 0)
    throw new RangeError('only a die with an even number of sides is re-made');
  const half = sides / 2;
  const shift = Math.round(sides / 3);
  const face: Readonly<Record<Twist, (value: number) => number>> = {
    steady: (value) => (value <= half ? half : half + 1),
    extremes: (value) => (value <= half ? 1 : sides),
    swing: (value) => (value <= half ? value - shift : value + shift),
    jackpot: (value) => (value === sides ? (sides * (sides + 1)) / 2 : 0),
  };
  return Array.from({ length: sides }, (_, index) => face[twist](index + 1));
}

/**
 * The ready-made decision dice with their number of faces. What the faces say is in the dictionaries
 * (`forge.recipe.<name>.faces`, a comma list), as it depends on the language.
 */
export const RECIPES = {
  yesNo: 2,
  maybe: 3,
  coin: 2,
  hands: 3,
  direction: 4,
  action: 6,
} as const;
export type Recipe = keyof typeof RECIPES;

export interface FaceStats {
  readonly mean: number;
  readonly standardDeviation: number;
}

/**
 * The average of the faces and how far a roll lands from it. Worked out from the faces rather than from a
 * distribution, which has an entry for every total in between: a face of a million would cost a million of them.
 * Undefined for a die with symbols, which has no average.
 */
export function faceStats(faces: readonly Face[]): FaceStats | undefined {
  if (faces.length === 0 || !faces.every(isNumericFace)) return undefined;
  const mean = faces.reduce((sum, face) => sum + face, 0) / faces.length;
  const variance =
    faces.reduce((sum, face) => sum + (face - mean) ** 2, 0) / faces.length;
  return { mean, standardDeviation: Math.sqrt(variance) };
}

/** Below, the same as, or above the standard die. */
export type Relation = 'less' | 'same' | 'more';

export interface Comparison {
  /** The standard die with as many faces. */
  readonly standard: FaceStats;
  readonly average: Relation;
  readonly risk: Relation;
}

function relation(value: number, reference: number): Relation {
  const difference = value - reference;
  // Floating point: the same average can come out a rounding step apart.
  // Stryker disable next-line EqualityOperator: no difference is exactly 10⁻⁹, so < and <= agree.
  if (Math.abs(difference) < 1e-9) return 'same';
  // Stryker disable next-line EqualityOperator: difference is never 0 here (returned above), so < 0 and <= 0 agree.
  return difference < 0 ? 'less' : 'more';
}

/** How a die with these statistics compares with the standard die of `sides` faces: its average, and its risk. */
export function compareWithStandard(
  stats: FaceStats,
  sides: number,
): Comparison {
  const standard = {
    mean: (sides + 1) / 2,
    standardDeviation: Math.sqrt((sides ** 2 - 1) / 12),
  };
  return {
    standard,
    average: relation(stats.mean, standard.mean),
    risk: relation(stats.standardDeviation, standard.standardDeviation),
  };
}

/** Each different face with how many times the die has it, in first-seen order. */
export function faceGroups(
  faces: readonly Face[],
): { readonly face: Face; readonly count: number }[] {
  const counts = new Map<Face, number>();
  for (const face of faces) counts.set(face, (counts.get(face) ?? 0) + 1);
  return [...counts].map(([face, count]) => ({ face, count }));
}

/**
 * The comma list of the editor as one text per face. Only the one space the list puts after a comma is taken off, so a
 * space just typed inside a face ("Try " on the way to "Try again") is not lost.
 */
export function faceFields(text: string): string[] {
  return text.split(',').map((field) => field.replace(/^ /, ''));
}

/** The list with one face changed; a comma would make two faces of it, so it is left out. */
export function withField(text: string, index: number, value: string): string {
  return faceFields(text)
    .map((field, at) => (at === index ? value.replaceAll(',', '') : field))
    .join(', ');
}

/** The list with one face more: the next number after a number, otherwise the last face again. */
export function withOneMore(text: string): string {
  const fields = faceFields(text);
  const last = fields[fields.length - 1].trim();
  const next = /^[+-]?\d+$/.test(last) ? String(Number(last) + 1) : last;
  return [...fields, next].join(', ');
}

/** The list without its last face. */
export function withOneLess(text: string): string {
  return faceFields(text).slice(0, -1).join(', ');
}

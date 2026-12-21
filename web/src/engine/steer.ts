// Steered rolls for a game master (issue #74): loaded faces and range limits, drawn from the exact distribution they
// leave, never by clamping a fair roll or by rejecting rolls until one fits.
import { isNumericFace, type Die, type Face } from './dice';
import { convolve, negate, type Distribution } from './distribution';
import { uniformInt, type DieResult, type RandomSource } from './random';

/** The heaviest a face can weigh: enough to load a die hard, small enough that every sum of weights stays exact. */
export const MAX_WEIGHT = 1000;

/** Whether `weights` fit a die of `faces` faces: whole numbers from 0 to MAX_WEIGHT, one per face, not all zero. */
export function validWeights(
  weights: readonly number[],
  faces: number,
): boolean {
  return (
    weights.length === faces &&
    weights.every(
      (weight) =>
        Number.isInteger(weight) && weight >= 0 && weight <= MAX_WEIGHT,
    ) &&
    weights.some((weight) => weight > 0)
  );
}

/** Whether every face weighs the same: such a die rolls like a fair one. */
export function isUniform(weights: readonly number[]): boolean {
  return weights.every((weight) => weight === weights[0]);
}

/** The chance of each face: its weight over the sum of all weights. */
export function faceProbabilities(weights: readonly number[]): number[] {
  const sum = weightSum(weights);
  return weights.map((weight) => weight / sum);
}

function weightSum(weights: readonly number[]): number {
  return weights.reduce((sum, weight) => sum + weight, 0);
}

/** The exact distribution of a numeric die whose faces carry these weights; a face of weight 0 never comes up. */
export function weightedDieDistribution(
  faces: readonly Face[],
  weights: readonly number[],
): Distribution {
  if (!faces.every(isNumericFace))
    throw new TypeError('a die with symbol faces has no sum');
  const possible = faces.filter((_, index) => weights[index] > 0);
  const min = Math.min(...possible);
  const probabilities = new Array<number>(Math.max(...possible) - min + 1).fill(
    0,
  );
  const chances = faceProbabilities(weights);
  faces.forEach((face, index) => {
    if (weights[index] > 0) probabilities[face - min] += chances[index];
  });
  return { min, probabilities };
}

/** A face index drawn by whole-number weights, exactly: a uniform integer below their sum, walked through the faces. */
export function weightedIndex(
  source: RandomSource,
  weights: readonly number[],
): number {
  let draw = uniformInt(source, weightSum(weights));
  let index = 0;
  while (draw >= weights[index]) {
    draw -= weights[index];
    index++;
  }
  return index;
}

const TWO_POW_27 = 2 ** 27;
const TWO_POW_53 = 2 ** 53;

/** A uniform real in [0, 1) carrying 53 random bits: the top 26 of one draw and 27 of the next. */
export function uniformUnit(source: RandomSource): number {
  const high = source.nextUint32() >>> 6;
  const low = source.nextUint32() >>> 5;
  return (high * TWO_POW_27 + low) / TWO_POW_53;
}

/**
 * An index drawn with a chance proportional to `masses` (non-negative, not all zero). The walk adds the masses in the
 * same order as the total, so it ends at the total exactly, and a uniform below 1 times the total stays below it: the
 * walk never runs off the end. An index of mass 0 adds nothing to the sum and so can never be where it stops.
 */
export function drawByMass(
  source: RandomSource,
  masses: readonly number[],
): number {
  const total = masses.reduce((sum, mass) => sum + mass, 0);
  const target = uniformUnit(source) * total;
  let index = 0;
  let cumulative = masses[0];
  while (target >= cumulative) {
    index++;
    cumulative += masses[index];
  }
  return index;
}

/** One die of a steered roll: the die and what each face weighs, 0 for a face the roll may not show. */
export interface SteeredDie {
  readonly die: Die;
  readonly weights: readonly number[];
  /** Set for a die taken away from the total (the d4 of `1d20-1d4`): its face counts negative. */
  readonly negative?: boolean;
}

/** What the die adds to the total when it shows this face: the face, or less the face for a die taken away. */
function signed(entry: SteeredDie, face: number): number {
  return entry.negative ? 0 - face : face;
}

/** Bounds on a roll's total, either or both; the total is the faces' sum plus the pool's flat modifier, if any. */
export interface TotalLimit {
  readonly min?: number;
  readonly max?: number;
  /** Added to the faces' sum (2d6+1): the bounds are on the total the table sees. */
  readonly modifier?: number;
}

/**
 * How much work a limit on the total may take: about one multiplication per value of the remaining dice's sum per face.
 * 100d20 needs some 4 million, 100d100 some 100 million: beyond this a phone would stall, and the limit is refused.
 */
export const STEER_BUDGET = 40_000_000;

/** Why a steered roll cannot be made: no outcome fits, or the pool is too big to limit its total exactly. */
export type SteerProblem = 'impossible' | 'tooLarge';

export type Steered =
  | { readonly ok: true; readonly results: DieResult[] }
  | { readonly ok: false; readonly problem: SteerProblem };

/** Whether every die has a face it may show: one whose faces all weigh nothing allows no roll at all. */
function rollable(dice: readonly SteeredDie[]): boolean {
  return dice.every((entry) => entry.weights.some((weight) => weight > 0));
}

/** Rough cost of the suffix sums below: the length of each partial sum times the faces convolved onto it. */
export function steerCost(dice: readonly SteeredDie[]): number {
  let span = 1;
  let cost = 0;
  for (let index = dice.length - 1; index >= 0; index--) {
    const faces = dice[index].die.faces as readonly number[];
    cost += span * faces.length;
    span += Math.max(...faces) - Math.min(...faces);
  }
  return cost;
}

/** Whether a limit on the total of these dice can be worked out within STEER_BUDGET. */
export function affordable(dice: readonly SteeredDie[]): boolean {
  return steerCost(dice) <= STEER_BUDGET;
}

/**
 * The distributions of the sum of each tail of the pool plus the modifier: `suffixes[k]` is dice k to the end plus the
 * modifier, and the last one is the modifier alone, for certain. `suffixes[0]` is the whole pool's total. A modifier
 * shifts every sum by the same amount, so the chances stay exactly those of the dice.
 */
function suffixSums(dice: readonly SteeredDie[], modifier = 0): Distribution[] {
  const suffixes: Distribution[] = [{ min: modifier, probabilities: [1] }];
  for (let index = dice.length - 1; index >= 0; index--) {
    const { die, weights, negative } = dice[index];
    const own = weightedDieDistribution(die.faces, weights);
    suffixes.unshift(convolve(negative ? negate(own) : own, suffixes[0]));
  }
  return suffixes;
}

function chanceOf(distribution: Distribution, value: number): number {
  return distribution.probabilities[value - distribution.min] ?? 0;
}

/**
 * The exact distribution of the total once the limit applies: the weighted pool's total, its modifier included, cut to
 * the bounds and scaled back up to sum to 1; undefined when no total within the bounds can come up.
 */
export function limitedTotal(
  dice: readonly SteeredDie[],
  limit: TotalLimit,
): Distribution | undefined {
  if (!rollable(dice)) return undefined;
  const total = suffixSums(dice, limit.modifier)[0];
  return restrict(total, limit);
}

function restrict(
  total: Distribution,
  limit: TotalLimit,
): Distribution | undefined {
  const masses = total.probabilities.map((probability, index) =>
    within(total.min + index, limit) ? probability : 0,
  );
  const sum = masses.reduce((acc, mass) => acc + mass, 0);
  if (sum === 0) return undefined;
  return { min: total.min, probabilities: masses.map((mass) => mass / sum) };
}

function within(value: number, limit: TotalLimit): boolean {
  return (
    (limit.min === undefined || value >= limit.min) &&
    (limit.max === undefined || value <= limit.max)
  );
}

/**
 * A roll of the dice by their weights, kept within the limit on the total, if any. Without one each die is drawn on
 * its own, exactly. With one the total is drawn first from its limited distribution, then each die's face given the
 * total still to make: the chance of a face times the chance that the dice after it make up the rest. That is the
 * exact conditional distribution of the faces given the total, so a limited roll looks like a fair roll that happened
 * to land there.
 */
export function steeredRoll(
  dice: readonly SteeredDie[],
  limit: TotalLimit | undefined,
  source: RandomSource,
): Steered {
  if (!rollable(dice)) return { ok: false, problem: 'impossible' };
  if (limit === undefined)
    return {
      ok: true,
      results: dice.map(({ die, weights }) =>
        result(die, weightedIndex(source, weights)),
      ),
    };
  if (!affordable(dice)) return { ok: false, problem: 'tooLarge' };
  const suffixes = suffixSums(dice, limit.modifier);
  const total = restrict(suffixes[0], limit);
  if (total === undefined) return { ok: false, problem: 'impossible' };
  let remaining = total.min + drawByMass(source, total.probabilities);
  const results = dice.map((entry, index) => {
    const { die, weights } = entry;
    const rest = suffixes[index + 1];
    const chances = faceProbabilities(weights);
    const faceIndex = drawByMass(
      source,
      (die.faces as readonly number[]).map(
        (face, at) =>
          chances[at] * chanceOf(rest, remaining - signed(entry, face)),
      ),
    );
    remaining -= signed(entry, die.faces[faceIndex] as number);
    return result(die, faceIndex);
  });
  return { ok: true, results };
}

function result(die: Die, faceIndex: number): DieResult {
  return { die, faceIndex, face: die.faces[faceIndex] };
}

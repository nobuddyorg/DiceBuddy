// The dice board (Learn → Dice board): a Galton board whose balls are real rolls. The pure parts live here, so the
// canvas only draws what this decides: which bin a total lands in, the path a ball takes there, how far off it all is.

import { binProbability, binsFor, type Bin } from './bins';
import { maxValue, type Distribution } from './distribution';

/** The board for one pool: its bins (one per total, or ranges for wide pools) and each bin's exact chance. */
export interface BoardModel {
  readonly bins: readonly Bin[];
  readonly probabilities: readonly number[];
  /** Peg rows: one fewer than bins, so the number of right bounces is the bin, as on a Galton board. */
  readonly rows: number;
  /** `lookup[total − min]` is the bin of that total; −1 for a total no bin holds (it cannot come up). */
  readonly lookup: Int32Array;
  readonly min: number;
}

/** The bins of the board are the charts' bins (bins.ts), so 20d20 gets about two dozen readable slots. */
export function boardModel(distribution: Distribution): BoardModel {
  const bins = binsFor(distribution);
  const min = distribution.min;
  const lookup = new Int32Array(maxValue(distribution) - min + 1).fill(-1);
  bins.forEach((bin, index) => {
    for (let total = bin.from; total <= bin.to; total++)
      lookup[total - min] = index;
  });
  return {
    bins,
    probabilities: bins.map((bin) => binProbability(distribution, bin)),
    rows: Math.max(0, bins.length - 1),
    lookup,
    min,
  };
}

/** The bin a total falls into, or −1. */
export function boardBin(model: BoardModel, total: number): number {
  const offset = total - model.min;
  return offset >= 0 && offset < model.lookup.length
    ? model.lookup[offset]
    : -1;
}

/**
 * A ball's way down: after each peg row, how many times it has bounced right so far. It starts at 0 above the top
 * peg and ends at `bin` below the last row; which rows it bounces right at is drawn from `random` (uniform in [0, 1)),
 * which only makes the path look natural – the bin was decided by the roll.
 */
export function pegPath(
  bin: number,
  rows: number,
  random: () => number,
): number[] {
  if (!Number.isInteger(bin) || bin < 0 || bin > rows) {
    throw new RangeError('the bin must be one of the rows + 1 slots');
  }
  // `bin` rights among `rows` bounces, every arrangement equally likely: pick each row right with the chance of
  // the rights still to place among the rows still to go.
  const path = [0];
  let rights = 0;
  for (let row = 0; row < rows; row++) {
    const left = rows - row;
    if (random() * left < bin - rights) rights++;
    path.push(rights);
  }
  return path;
}

/**
 * Where a ball is across the board, in slot widths from the left edge, after `row` rows with `rights` right bounces.
 * It starts in the middle; every bounce is half a slot; after the last row it sits in the middle of slot `rights`.
 */
export function slotPosition(rows: number, row: number, rights: number) {
  return (rows + 1) / 2 + rights - row / 2;
}

/**
 * The total variation distance between the bins' rolled shares and their exact chances: half the sum of
 * |count / n − p|, from 0 (the same) to 1 (nothing in common). Before the first roll there is nothing to compare: NaN.
 */
export function totalVariation(
  counts: readonly number[],
  probabilities: readonly number[],
): number {
  const rolls = counts.reduce((sum, count) => sum + count, 0);
  // Stryker disable next-line ConditionalExpression: with no rolls every share is 0/0 = NaN, and so is the sum.
  if (rolls === 0) return Number.NaN;
  let sum = 0;
  for (let index = 0; index < probabilities.length; index++)
    sum += Math.abs((counts[index] ?? 0) / rolls - probabilities[index]);
  return sum / 2;
}

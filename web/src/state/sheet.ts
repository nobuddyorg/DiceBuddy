// The printable cheat sheet (issue #58): which pools are on it, and the rows of odds printed for each.

import { binProbability, binsFor, type Bin } from '@/engine/bins';
import {
  probabilityAtLeast,
  probabilityAtMost,
  type Distribution,
} from '@/engine/distribution';
import { MAX_SHEET_POOLS } from '@/storage/schema';

/** One line of a pool's table: a total, or a range of totals for a wide pool, and its three chances. */
export interface SheetRow {
  readonly bin: Bin;
  /** P(X = x), or P(from ≤ X ≤ to) for a range. */
  readonly exactly: number;
  /** P(X ≥ from): the total, or the range's first one, or more. */
  readonly atLeast: number;
  /** P(X ≤ to): the total, or the range's last one, or less. */
  readonly atMost: number;
}

/**
 * The rows of a pool's table, as its chart draws it (binsFor): a row per total up to 40 likely totals, otherwise at
 * most 24 round ranges and the open ends, so 5d6+22d100+20d20 fits a page instead of filling 2,584 lines.
 */
export function sheetRows(distribution: Distribution): SheetRow[] {
  return binsFor(distribution).map((bin) => ({
    bin,
    exactly: binProbability(distribution, bin),
    atLeast: probabilityAtLeast(distribution, bin.from),
    atMost: probabilityAtMost(distribution, bin.to),
  }));
}

/** The sheet with `notations` added at the end: none twice, and no more than MAX_SHEET_POOLS. */
export function addToSheet(
  sheet: readonly string[],
  notations: readonly string[],
): string[] {
  const next = [...sheet];
  for (const notation of notations)
    if (!next.includes(notation)) next.push(notation);
  return next.slice(0, MAX_SHEET_POOLS);
}

/** Whether there is room on the sheet for another pool. */
export function sheetHasRoom(sheet: readonly string[]): boolean {
  return sheet.length < MAX_SHEET_POOLS;
}

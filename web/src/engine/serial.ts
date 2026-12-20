// Does a roll depend on the one before? The bench's other tests count faces, so they cannot see a die that shows
// every face equally often in a telling order. A throw that slides instead of tumbling shows the same face again; a
// die that flips once shows the opposite face; results set down or written by hand repeat too rarely. Both tests here
// take the counts of the faces as given, so a die that is merely biased does not look order-dependent: bias is the
// chi-square's question, order is theirs.
import { chiSquareCdf } from './chiSquare';
import { normalCdf } from './normal';

/** Expected repeats a fair die needs before the repeat test means much: five, as for a chi-square cell. */
export const MIN_EXPECTED_REPEATS = 5;

/** The rolls a fair die of `faces` faces needs for five expected repeats: n − 1 pairs, each a repeat with chance 1/k. */
export function repeatMinimumRolls(faces: number): number {
  return MIN_EXPECTED_REPEATS * faces + 1;
}

export interface Repeats {
  /** Neighbouring rolls: n − 1. */
  readonly pairs: number;
  /** How often a roll showed the same face as the one before. */
  readonly observed: number;
  /** E[R] over every order of these rolls: Σ cᵢ(cᵢ − 1) / n. */
  readonly expected: number;
  /** √Var(R) over every order of these rolls. */
  readonly sd: number;
  /** (R − E) / sd: above 0 the die repeats more than chance, below it less. */
  readonly z: number;
  /**
   * Two-sided, from the normal approximation with the exact mean and variance. Without a continuity correction: on
   * fair dice it keeps its 5 % (4.2–5.2 % simulated for d2 to d20, from the minimum rolls to ten times as many), where
   * a correction of ½ made it timid (1–4 %).
   */
  readonly pValue: number;
}

/** The falling factorial x(x − 1)…(x − m + 1). */
function falling(x: number, m: number): number {
  let product = 1;
  for (let i = 0; i < m; i++) product *= x - i;
  return product;
}

/**
 * The repeat test: how often a roll showed the same face as the one before, against every order of the same rolls
 * being equally likely (the permutation null, which keeps the counts). With counts cᵢ and n rolls, a neighbouring pair
 * repeats with chance Σ cᵢ⁽²⁾ / n⁽²⁾, two overlapping pairs (three equal rolls in a row) with Σ cᵢ⁽³⁾ / n⁽³⁾, and two
 * separate pairs with (Σ cᵢ⁽⁴⁾ + (Σ cᵢ⁽²⁾)² − Σ (cᵢ⁽²⁾)²) / n⁽⁴⁾, x⁽ᵐ⁾ being the falling factorial; the mean and the
 * variance of the count follow exactly from those. Undefined with fewer than four rolls, or when every order gives the
 * same count (only one face has come up).
 */
export function repeats(
  sequence: readonly number[],
  faces: number,
): Repeats | undefined {
  const n = sequence.length;
  // Stryker disable next-line ConditionalExpression: below four rolls the moments come out 0 / 0, and the check on the variance turns that away as well.
  if (n < 4) return undefined;
  const counts = new Array<number>(faces).fill(0);
  for (const face of sequence) counts[face]++;
  const observed = sequence
    .slice(1)
    .filter((face, index) => face === sequence[index]).length;
  let two = 0;
  let three = 0;
  let four = 0;
  let twoSquared = 0;
  for (const c of counts) {
    two += falling(c, 2);
    three += falling(c, 3);
    four += falling(c, 4);
    twoSquared += falling(c, 2) ** 2;
  }
  const pairs = n - 1;
  const expected = two / n;
  const overlapping = three / falling(n, 3);
  const separate = (four + two * two - twoSquared) / falling(n, 4);
  const secondMoment =
    expected + 2 * (n - 2) * overlapping + (n - 2) * (n - 3) * separate;
  const variance = secondMoment - expected * expected;
  // Only one face: every order is the same sequence, and the variance is 0 up to rounding.
  // Stryker disable next-line EqualityOperator: no variance of whole-number counts is exactly 1e-9, so > and >= agree.
  if (!(variance > 1e-9)) return undefined;
  const sd = Math.sqrt(variance);
  const z = (observed - expected) / sd;
  return {
    pairs,
    observed,
    expected,
    sd,
    z,
    pValue: 2 * (1 - normalCdf(Math.abs(z))),
  };
}

/** Five expected pairs per cell of the k × k table for a fair die: (n − 1) / k² ≥ 5. */
export function transitionMinimumRolls(faces: number): number {
  return MIN_EXPECTED_REPEATS * faces * faces + 1;
}

export interface Transition {
  /** The face index of the earlier roll. */
  readonly from: number;
  /** The face index of the roll right after it. */
  readonly to: number;
  readonly observed: number;
  readonly expected: number;
}

export interface Transitions {
  /** counts[i][j]: how often face j came right after face i. */
  readonly counts: readonly (readonly number[])[];
  readonly statistic: number;
  readonly degreesOfFreedom: number;
  readonly pValue: number;
  /** The pair that came up most above its expectation, by (O − E) / √E. */
  readonly most: Transition;
}

/**
 * The transition test: the k × k table of each face against the face right after it, and Pearson's χ² test of
 * independence on it, with (r − 1)(c − 1) degrees of freedom for the r faces seen first and c seen second (Anderson &
 * Goodman 1957, "Statistical inference about Markov chains": the overlapping pairs of one sequence still give the
 * usual χ² limit). It catches any face that favours a follower – the same face, the opposite one, a neighbour – but
 * needs about 5k² rolls. A single-look figure, like the early-against-late test. Undefined until at least two faces
 * have come up both first and second in a pair.
 */
export function transitions(
  sequence: readonly number[],
  faces: number,
): Transitions | undefined {
  const counts = Array.from({ length: faces }, () =>
    new Array<number>(faces).fill(0),
  );
  for (let index = 1; index < sequence.length; index++)
    counts[sequence[index - 1]][sequence[index]]++;
  const rowTotals = counts.map((row) => row.reduce((sum, c) => sum + c, 0));
  const columnTotals = counts[0].map((_, column) =>
    counts.reduce((sum, row) => sum + row[column], 0),
  );
  const rows = rowTotals.flatMap((total, index) => (total > 0 ? [index] : []));
  const columns = columnTotals.flatMap((total, index) =>
    total > 0 ? [index] : [],
  );
  if (rows.length < 2 || columns.length < 2) return undefined;
  const total = sequence.length - 1;
  const cells: Transition[] = rows.flatMap((from) =>
    columns.map((to) => ({
      from,
      to,
      observed: counts[from][to],
      expected: (rowTotals[from] * columnTotals[to]) / total,
    })),
  );
  const statistic = cells.reduce(
    (sum, cell) => sum + (cell.observed - cell.expected) ** 2 / cell.expected,
    0,
  );
  const residual = (cell: Transition) =>
    (cell.observed - cell.expected) / Math.sqrt(cell.expected);
  const degreesOfFreedom = (rows.length - 1) * (columns.length - 1);
  return {
    counts,
    statistic,
    degreesOfFreedom,
    pValue: 1 - chiSquareCdf(statistic, degreesOfFreedom),
    most: cells.reduce((best, cell) =>
      residual(cell) > residual(best) ? cell : best,
    ),
  };
}

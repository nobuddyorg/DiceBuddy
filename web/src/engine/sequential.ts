// A live, anytime-valid fairness test for a physical die: it may be looked at after every roll and stopped whenever.
//
// Why not chi-square after every roll? A fixed-size test is only valid if it is run once, at the planned number of
// rolls. Checking it after every roll and stopping at the first p < 0.05 raises the false-alarm rate far above 5 %
// (with a few hundred looks, to well over 30 %). Here the evidence is an e-process instead (Ramdas, Grünwald, Vovk &
// Shafer 2023, "Game-theoretic statistics and safe anytime-valid inference", Statistical Science 38(4)): a number that
// a fair die keeps at 1 on average whatever was rolled before, so by Ville's inequality a fair die pushes it to 20 or
// more, ever, with probability at most 1/20. Stopping when it crosses 20 is therefore a 5 % test however often one
// looks, and continuing to roll never invalidates it.
//
// The evidence. For every face i the hits form a Bernoulli stream with chance 1/k under fairness. Mixing the
// likelihood ratio over a Beta(a, b) prior gives the beta-binomial mixture martingale, the two-category case of the
// Dirichlet-multinomial mixture of Lindon & Malek (2022, "Anytime-valid inference for multinomial count data",
// NeurIPS) and the conjugate mixture of Howard, Ramdas, McAuliffe & Sekhon (2021, "Time-uniform, nonparametric,
// nonasymptotic confidence sequences", Annals of Statistics 49(2)):
//
//   Mᵢ(p) = B(a + xᵢ, b + n − xᵢ) / B(a, b) / (pˣⁱ (1 − p)ⁿ⁻ˣⁱ)
//
// The evidence against fairness is the average E = (1/k) Σ Mᵢ(1/k) – an average of test martingales is one again.
// Simulation (see sequential.test.ts) chose this over the full Dirichlet mixture: for the bias real dice have (one
// heavy face, its opposite light) it stops sooner, markedly so for a d20, where the Dirichlet mixture pays for 19
// dimensions at once. The prior is centred on fairness and worth four rolls of every face (a = 4, b = 4(k − 1)),
// which in the same simulations gave the shortest typical stopping times for a d6 to a d20.
//
// The intervals. The same martingale, inverted, is a confidence sequence for each face's chance:
// Cᵢ = { p : Mᵢ(p) < k/α } holds at all times at once with probability ≥ 1 − α/k, so all k of them hold together with
// probability ≥ 1 − α (Bonferroni). A face whose interval leaves 1/k has Mᵢ(1/k) ≥ k/α, which makes E ≥ 1/α: a
// flagged face always comes with a "likely biased" verdict. A die "looks fair" when every face's interval lies within
// the chosen tolerance of 1/k – an equivalence statement that is honest at any time, unlike "p ≥ 0.05". Because all
// tolerances are read off the same simultaneous intervals, choosing or changing the tolerance never costs validity.
import { logGamma } from './chiSquare';

/** The false-alarm rate: a fair die is called biased with at most this probability, however long it is tested. */
export const LAB_ALPHA = 0.05;
/** The prior on each face's chance is worth this many rolls of every face. */
export const PRIOR_ROLLS_PER_FACE = 4;
/** The tolerances a die can be checked against: every face's chance within this share of 1/k. */
export const TOLERANCES = [0.1, 0.25, 0.5] as const;
export const DEFAULT_TOLERANCE = 0.5;
/** Outlooks beyond this many rolls are not given: "a very long time" is the honest answer. */
export const OUTLOOK_LIMIT = 100_000;

function logBeta(a: number, b: number): number {
  return logGamma(a) + logGamma(b) - logGamma(a + b);
}

/** The prior Beta(a, b) for one face of a k-sided die: mean 1/k, worth PRIOR_ROLLS_PER_FACE rolls of each face. */
export function facePrior(faces: number): { a: number; b: number } {
  return {
    a: PRIOR_ROLLS_PER_FACE,
    b: PRIOR_ROLLS_PER_FACE * (faces - 1),
  };
}

/** ln Mᵢ(p): the beta-binomial mixture likelihood ratio of x hits in n rolls against a chance of p (0 < p < 1). */
export function logMixtureRatio(
  hits: number,
  rolls: number,
  p: number,
  faces: number,
): number {
  const { a, b } = facePrior(faces);
  return (
    logBeta(a + hits, b + rolls - hits) -
    logBeta(a, b) -
    hits * Math.log(p) -
    (rolls - hits) * Math.log(1 - p)
  );
}

/** ln of the mean of exp(values), without overflow; the values are finite log ratios. */
function logMeanExp(values: readonly number[]): number {
  const top = Math.max(...values);
  return (
    top +
    Math.log(
      values.reduce((sum, value) => sum + Math.exp(value - top), 0) /
        values.length,
    )
  );
}

/** ln E: the log of the average of the faces' mixture ratios at 1/k. Real-valued counts are allowed (for planning). */
export function logEvidence(counts: readonly number[]): number {
  const faces = counts.length;
  const rolls = counts.reduce((sum, count) => sum + count, 0);
  return logMeanExp(
    counts.map((hits) => logMixtureRatio(hits, rolls, 1 / faces, faces)),
  );
}

/** The point where `f` crosses zero between `low` (f < 0) and `high` (f ≥ 0), in either order, by bisection. */
function crossing(f: (x: number) => number, low: number, high: number): number {
  // Stryker disable next-line EqualityOperator: 60 halvings already reach neighbouring doubles; one more changes nothing.
  for (let step = 0; step < 60; step++) {
    const middle = (low + high) / 2;
    // Stryker disable next-line EqualityOperator: f is never exactly 0 at a midpoint.
    if (f(middle) < 0) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/**
 * The confidence sequence for one face's chance after `hits` of `rolls`: valid at every number of rolls at once, and
 * together with the other faces' (each at α/k) with probability at least 1 − α.
 */
export function faceBounds(
  hits: number,
  rolls: number,
  faces: number,
  alpha = LAB_ALPHA,
): { lower: number; upper: number } {
  // Stryker disable next-line ConditionalExpression: with no rolls, hits = 0 = rolls gives 0 and 1 below as well.
  if (rolls === 0) return { lower: 0, upper: 1 };
  const threshold = Math.log(faces / alpha);
  const f = (p: number) => logMixtureRatio(hits, rolls, p, faces) - threshold;
  // Mᵢ is log-convex in p with its minimum (below 1, so inside the set) at the observed share.
  const share = hits / rolls;
  // Stryker disable next-line ConditionalExpression: with no hits the bisection between 0 and the smallest double lands on 0 as well.
  const lower = hits === 0 ? 0 : crossing(f, share, Number.MIN_VALUE);
  // Next to 1 the ratio can stay below the threshold in floating point (all but one roll on one face): the bound is 1.
  // Stryker disable next-line ArithmeticOperator: past 1 the ratio is NaN, never "below", and the bisection lands on the same bound.
  const edge = 1 - Number.EPSILON;
  // Stryker disable next-line ConditionalExpression,EqualityOperator: with every roll a hit the ratio stays below 1 up to the edge; f is never exactly 0 there.
  const upper = hits === rolls || f(edge) < 0 ? 1 : crossing(f, share, edge);
  return { lower, upper };
}

/**
 * The funnel a fair face's share stays inside, at all times at once (with the other faces, with probability 1 − α):
 * the shares x/n with Mᵢ(1/k) below k/α. A face whose line leaves it is flagged.
 */
export function fairFunnel(
  rolls: number,
  faces: number,
  alpha = LAB_ALPHA,
): { lower: number; upper: number } {
  // Stryker disable next-line ConditionalExpression: with no rolls the ratio is 1 at both ends, which gives 0 and 1 below as well.
  if (rolls === 0) return { lower: 0, upper: 1 };
  const p = 1 / faces;
  const threshold = Math.log(faces / alpha);
  const f = (hits: number) =>
    logMixtureRatio(hits, rolls, p, faces) - threshold;
  // Convex in x (log-gamma is convex), with its minimum below the threshold near the expected count.
  const centre = rolls * p;
  // Stryker disable next-line EqualityOperator: f is never exactly 0 at 0 hits.
  const lower = f(0) < 0 ? 0 : crossing(f, centre, 0) / rolls;
  // Stryker disable next-line ConditionalExpression,EqualityOperator: when f stays below 0 up to `rolls`, the bisection lands on rolls, so 1, as well.
  const upper = f(rolls) < 0 ? 1 : crossing(f, centre, rolls) / rolls;
  return { lower, upper };
}

/** Whether every face's interval, at these (possibly fractional) counts, lies within the tolerance (0 < τ < 1) of 1/k. */
export function withinTolerance(
  counts: readonly number[],
  tolerance: number,
  alpha = LAB_ALPHA,
): boolean {
  const faces = counts.length;
  const rolls = counts.reduce((sum, count) => sum + count, 0);
  // Stryker disable next-line ConditionalExpression: with no rolls every share is NaN, which is inside nothing.
  if (rolls === 0) return false;
  const p = 1 / faces;
  const low = p * (1 - tolerance);
  const high = p * (1 + tolerance);
  const threshold = Math.log(faces / alpha);
  // The interval holds the observed share and is convex: it fits when the share does and both edges are excluded.
  return counts.every((hits) => {
    const share = hits / rolls;
    return (
      // Stryker disable next-line EqualityOperator: a share exactly on the edge has its ratio there at the minimum, below the threshold, so > and ≥ agree.
      share > low &&
      // Stryker disable next-line EqualityOperator: a share exactly on the edge has its ratio there at the minimum, below the threshold, so < and ≤ agree.
      share < high &&
      // Stryker disable next-line EqualityOperator: the ratio never lands exactly on the threshold.
      logMixtureRatio(hits, rolls, low, faces) >= threshold &&
      // Stryker disable next-line EqualityOperator: the ratio never lands exactly on the threshold.
      logMixtureRatio(hits, rolls, high, faces) >= threshold
    );
  });
}

/** The smallest whole n ≥ `from` for which `reaches(n)` holds, by doubling then bisection; undefined past the limit. */
function firstReaching(
  from: number,
  reaches: (rolls: number) => boolean,
): number | undefined {
  let low = from;
  let high = from;
  while (!reaches(high)) {
    if (high >= OUTLOOK_LIMIT) return undefined;
    low = high;
    high = Math.min(OUTLOOK_LIMIT, high * 2);
  }
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (reaches(middle)) high = middle;
    else low = middle;
  }
  return high;
}

/**
 * How many rolls a die with these face chances typically needs: the roll count at which the evidence, along the
 * typical path (every face hit exactly its expected share), reaches 1/α. Undefined beyond OUTLOOK_LIMIT.
 */
export function rollsToDetect(
  chances: readonly number[],
  alpha = LAB_ALPHA,
  from = 1,
): number | undefined {
  const target = Math.log(1 / alpha);
  return firstReaching(
    from,
    // Stryker disable next-line EqualityOperator: the evidence never lands exactly on 1/α.
    (rolls) => logEvidence(chances.map((c) => c * rolls)) >= target,
  );
}

/** How many rolls a die with these face chances typically needs until every face's interval fits the tolerance. */
export function rollsToCertify(
  chances: readonly number[],
  tolerance: number,
  alpha = LAB_ALPHA,
  from = 1,
): number | undefined {
  const p = 1 / chances.length;
  // A die outside the tolerance never fits it, so the search below would give up at the limit all the same: this saves it.
  // Stryker disable next-line ConditionalExpression,MethodExpression,ArrowFunction,EqualityOperator: see above.
  if (chances.some((c) => Math.abs(c / p - 1) >= tolerance)) return undefined;
  return firstReaching(from, (rolls) =>
    withinTolerance(
      chances.map((c) => c * rolls),
      tolerance,
      alpha,
    ),
  );
}

/** A die where one face comes up `factor` times as often as it should and the others share the rest. */
export function loadedChances(faces: number, factor: number): number[] {
  const heavy = Math.min(1, factor / faces);
  return [
    heavy,
    ...new Array<number>(faces - 1).fill((1 - heavy) / (faces - 1)),
  ];
}

export type LabVerdict =
  'keepRolling' | 'looksFair' | 'biased' | 'slightlyBiased';

export interface FaceReport {
  readonly count: number;
  /** The observed share of rolls. */
  readonly share: number;
  /** The anytime-valid simultaneous interval for the face's chance. */
  readonly lower: number;
  readonly upper: number;
  /** The share relative to fair: +0.2 means 20 % more often than it should. */
  readonly relative: number;
  /** Set when the interval excludes 1/k: the face comes up too often or too rarely. */
  readonly flag?: 'often' | 'rarely';
}

export interface SequentialReport {
  readonly rolls: number;
  readonly faces: number;
  readonly alpha: number;
  readonly tolerance: number;
  readonly counts: readonly number[];
  /** ln E after the last roll. */
  readonly logEvidence: number;
  /** The highest ln E so far and the roll it was reached at (0 before any roll). */
  readonly peakLogEvidence: number;
  readonly peakAt: number;
  /** The roll at which the evidence first reached 1/α: from there on the die is called biased. */
  readonly crossedAt?: number;
  /** The anytime-valid p-value, 1 / (highest E so far), capped at 1: valid however often it was looked at. */
  readonly pValue: number;
  readonly faceReports: readonly FaceReport[];
  /** The largest relative deviation of any face from 1/k: observed, and the simultaneous interval around it. */
  readonly deviation: {
    readonly estimate: number;
    readonly lower: number;
    readonly upper: number;
  };
  readonly verdict: LabVerdict;
  /** Typical further rolls: until "looks fair" if the die is as fair as it now looks, until "likely biased" if not. */
  readonly outlook: { readonly toFair?: number; readonly toBiased?: number };
  /** ln E after each roll, for the evidence chart. */
  readonly history: readonly number[];
}

/**
 * The observed shares shrunk towards fair so that their spread is what the counts warrant beyond chance:
 * θ = 1/k + s (θ̂ − 1/k) with s² = max(0, 1 − (k − 1)/χ²), as E[χ²] = k − 1 + n·w² (a James–Stein-type estimate).
 * Small samples otherwise look far more biased than they are, and the outlook would promise a quick verdict.
 */
export function shrunkChances(counts: readonly number[]): number[] {
  const faces = counts.length;
  const rolls = counts.reduce((sum, count) => sum + count, 0);
  const p = 1 / faces;
  if (rolls === 0) return counts.map(() => p);
  const expected = rolls * p;
  const statistic = counts.reduce(
    (sum, count) => sum + (count - expected) ** 2 / expected,
    0,
  );
  const shrink =
    // Stryker disable next-line EqualityOperator: at χ² = k − 1 the square root is 0 either way.
    statistic > faces - 1 ? Math.sqrt(1 - (faces - 1) / statistic) : 0;
  return counts.map((count) => p + shrink * (count / rolls - p));
}

/** The live test over a sequence of face indices (0-based) of a die with `faces` equally likely faces. */
export function sequentialTest(
  sequence: readonly number[],
  faces: number,
  {
    alpha = LAB_ALPHA,
    tolerance = DEFAULT_TOLERANCE,
  }: { alpha?: number; tolerance?: number } = {},
): SequentialReport {
  if (!Number.isInteger(faces) || faces < 2)
    throw new RangeError('a test needs at least two faces');
  const p = 1 / faces;
  const target = Math.log(1 / alpha);
  const faceTarget = Math.log(faces / alpha);
  const counts = new Array<number>(faces).fill(0);
  const history: number[] = [];
  let peakLogEvidence = 0;
  let peakAt = 0;
  let crossedAt: number | undefined;
  sequence.forEach((faceIndex, index) => {
    if (!Number.isInteger(faceIndex) || faceIndex < 0 || faceIndex >= faces)
      throw new RangeError(`face index ${faceIndex} is not on the die`);
    counts[faceIndex]++;
    const rolls = index + 1;
    const ratios = counts.map((hits) => logMixtureRatio(hits, rolls, p, faces));
    const evidence = logMeanExp(ratios);
    history.push(evidence);
    // Stryker disable next-line EqualityOperator: the evidence never repeats its peak exactly.
    if (evidence > peakLogEvidence) {
      peakLogEvidence = evidence;
      peakAt = rolls;
    }
    // A single face past k/α implies E ≥ 1/α; checking it too keeps the two exactly in step despite rounding.
    if (
      crossedAt === undefined &&
      // Stryker disable next-line EqualityOperator: the evidence never lands exactly on 1/α.
      (evidence >= target ||
        // A face past k/α puts the average past 1/α already: this only guards against rounding.
        // Stryker disable next-line ConditionalExpression,EqualityOperator,MethodExpression,ArrowFunction: see above.
        ratios.some((ratio) => ratio >= faceTarget))
    )
      crossedAt = rolls;
  });
  const rolls = sequence.length;
  const faceReports: FaceReport[] = counts.map((count) => {
    const share = rolls === 0 ? p : count / rolls;
    const { lower, upper } = faceBounds(count, rolls, faces, alpha);
    // With no rolls the ratio is 1, below the threshold.
    const excluded =
      // Stryker disable next-line EqualityOperator: the ratio never lands exactly on the threshold.
      logMixtureRatio(count, rolls, p, faces) >= faceTarget;
    // Stryker disable next-line EqualityOperator: a face at exactly 1/k has its ratio at the minimum, never excluded.
    const flag: FaceReport['flag'] = share > p ? 'often' : 'rarely';
    return {
      count,
      share,
      lower,
      upper,
      relative: share / p - 1,
      ...(excluded ? { flag } : {}),
    };
  });
  const deviation = {
    estimate: Math.max(...faceReports.map((face) => Math.abs(face.relative))),
    lower: Math.max(
      ...faceReports.map((face) =>
        Math.max(0, face.lower / p - 1, 1 - face.upper / p),
      ),
    ),
    upper: Math.max(
      ...faceReports.map((face) =>
        Math.max(face.upper / p - 1, 1 - face.lower / p),
      ),
    ),
  };
  const biased = crossedAt !== undefined;
  const fits = withinTolerance(counts, tolerance, alpha);
  const verdict: LabVerdict = biased
    ? fits
      ? 'slightlyBiased'
      : 'biased'
    : fits
      ? 'looksFair'
      : 'keepRolling';
  const chances = shrunkChances(counts);
  const toFair = fits
    ? undefined
    : rollsToCertify(chances, tolerance, alpha, rolls + 1);
  // A die that looks exactly fair is never detected: the search would give up at the limit all the same.
  // Stryker disable next-line ArrowFunction,ConditionalExpression: see above.
  const looksExactlyFair = chances.every((c) => c === p);
  const toBiased =
    biased || looksExactlyFair
      ? undefined
      : rollsToDetect(chances, alpha, rolls + 1);
  return {
    rolls,
    faces,
    alpha,
    tolerance,
    counts,
    logEvidence: history.at(-1) ?? 0,
    peakLogEvidence,
    peakAt,
    ...(crossedAt === undefined ? {} : { crossedAt }),
    pValue: Math.min(1, Math.exp(-peakLogEvidence)),
    faceReports,
    deviation,
    verdict,
    outlook: {
      ...(toFair === undefined ? {} : { toFair: toFair - rolls }),
      ...(toBiased === undefined ? {} : { toBiased: toBiased - rolls }),
    },
    history,
  };
}

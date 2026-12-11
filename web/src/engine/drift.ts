// Does a die change while it is tested? Wear, a chipped edge or a "warming up" throw show as bias that moves over time.
import { chiSquareCdf } from './chiSquare';

/** The classic single-look interval for a share: Wilson's score interval (Wilson 1927), good even for small counts. */
export function wilsonInterval(
  hits: number,
  rolls: number,
  z = 1.959963984540054,
): { lower: number; upper: number } {
  if (rolls === 0) return { lower: 0, upper: 1 };
  const share = hits / rolls;
  const z2 = z * z;
  const centre = (share + z2 / (2 * rolls)) / (1 + z2 / rolls);
  const half =
    (z / (1 + z2 / rolls)) *
    Math.sqrt((share * (1 - share)) / rolls + z2 / (4 * rolls * rolls));
  return {
    lower: Math.max(0, centre - half),
    upper: Math.min(1, centre + half),
  };
}

/** Pearson's χ² of counts against equal chances. */
function unevenness(counts: readonly number[], rolls: number): number {
  const expected = rolls / counts.length;
  return counts.reduce(
    (sum, count) => sum + (count - expected) ** 2 / expected,
    0,
  );
}

/** The window the drift chart slides over: five expected rolls per face at least, an eighth of the rolls at most. */
export function driftWindow(faces: number, rolls: number): number {
  return Math.max(5 * faces, Math.round(rolls / 8));
}

export interface DriftPoint {
  /** The last roll in the window (1-based). */
  readonly end: number;
  /**
   * How uneven the window is, standardised: (χ² − (k − 1)) / √(2(k − 1)). A fair die keeps it around 0, mostly
   * within ±2; a stretch above 2 is a stretch where the die looked biased.
   */
  readonly z: number;
}

/** The unevenness of a sliding window of `window` rolls, every `step` rolls; empty until one window is full. */
export function driftSeries(
  sequence: readonly number[],
  faces: number,
  window = driftWindow(faces, sequence.length),
  step = Math.max(1, Math.floor(window / 4)),
): DriftPoint[] {
  const points: DriftPoint[] = [];
  const counts = new Array<number>(faces).fill(0);
  const df = faces - 1;
  sequence.forEach((faceIndex, index) => {
    counts[faceIndex]++;
    // Stryker disable next-line ConditionalExpression: before the window is full sequence[index − window] is undefined, and counts[undefined] is no face's count.
    if (index >= window) counts[sequence[index - window]]--;
    const end = index + 1;
    if (end >= window && (end - window) % step === 0)
      points.push({
        end,
        z: (unevenness(counts, window) - df) / Math.sqrt(2 * df),
      });
  });
  return points;
}

export interface Homogeneity {
  readonly early: readonly number[];
  readonly late: readonly number[];
  readonly statistic: number;
  readonly degreesOfFreedom: number;
  readonly pValue: number;
}

/**
 * Early half against late half (the split is fixed in advance, so it cannot be chosen to look dramatic): Pearson's
 * χ² test of homogeneity on the 2 × k table. A single-look figure – unlike the live test it is not anytime-valid.
 * Undefined before both halves have rolls on at least two faces.
 */
export function earlyVersusLate(
  sequence: readonly number[],
  faces: number,
): Homogeneity | undefined {
  const half = Math.floor(sequence.length / 2);
  const early = new Array<number>(faces).fill(0);
  const late = new Array<number>(faces).fill(0);
  sequence.forEach((faceIndex, index) => {
    (index < half ? early : late)[faceIndex]++;
  });
  const columns = early
    .map((count, index) => [count, late[index]] as const)
    .filter(([a, b]) => a + b > 0);
  // With no early half there is at most one roll, so at most one column.
  if (columns.length < 2) return undefined;
  const earlyTotal = half;
  const lateTotal = sequence.length - half;
  const total = sequence.length;
  let statistic = 0;
  for (const [a, b] of columns) {
    const column = a + b;
    const expectedEarly = (column * earlyTotal) / total;
    const expectedLate = (column * lateTotal) / total;
    statistic +=
      (a - expectedEarly) ** 2 / expectedEarly +
      (b - expectedLate) ** 2 / expectedLate;
  }
  const degreesOfFreedom = columns.length - 1;
  return {
    early,
    late,
    statistic,
    degreesOfFreedom,
    pValue: 1 - chiSquareCdf(statistic, degreesOfFreedom),
  };
}

/**
 * Each face's running share after every roll, sampled at about `points` roll counts (always including the last):
 * the lines of the funnel chart.
 */
export function runningShares(
  sequence: readonly number[],
  faces: number,
  points = 120,
): { rolls: number[]; shares: number[][] } {
  const step = Math.max(1, Math.ceil(sequence.length / points));
  const counts = new Array<number>(faces).fill(0);
  const rolls: number[] = [];
  const shares: number[][] = Array.from({ length: faces }, () => []);
  sequence.forEach((faceIndex, index) => {
    counts[faceIndex]++;
    const n = index + 1;
    if (n % step === 0 || n === sequence.length) {
      rolls.push(n);
      counts.forEach((count, face) => shares[face].push(count / n));
    }
  });
  return { rolls, shares };
}

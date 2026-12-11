/** Pixels as a canvas gives them (ImageData): four bytes per pixel, red, green, blue and alpha, row by row. */
export interface RgbaImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray | Uint8Array;
}

export type Colour = readonly [number, number, number];

/** The colour of pixel `index` (row by row from the top left). */
export function colourAt(image: RgbaImage, index: number): Colour {
  return [
    image.data[index * 4],
    image.data[index * 4 + 1],
    image.data[index * 4 + 2],
  ];
}

/** How far apart two colours are: the straight-line distance in RGB, 0 to about 441. */
export function colourDistance(a: Colour, b: Colour): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/**
 * Otsu's threshold: the level that splits a histogram into the two classes with the largest variance between them.
 * Values up to and including it are the lower class. A histogram with a single level gives that level.
 */
export function otsu(histogram: readonly number[]): number {
  let total = 0;
  let sum = 0;
  histogram.forEach((count, level) => {
    total += count;
    sum += level * count;
  });
  let lowCount = 0;
  let lowSum = 0;
  let best = 0;
  // Where no split parts the histogram (a single level, or none): that level, or −1.
  let threshold = histogram.findIndex((count) => count > 0);
  histogram.forEach((count, level) => {
    lowCount += count;
    lowSum += level * count;
    const highCount = total - lowCount;
    // A split with nothing on one side divides 0 by 0: NaN, which never beats the best.
    const difference = lowSum / lowCount - (sum - lowSum) / highCount;
    const between = lowCount * highCount * difference * difference;
    if (between > best) {
      best = between;
      threshold = level;
    }
  });
  return threshold;
}

/** A histogram of values rounded to whole levels from 0 to `levels − 1`; larger ones count as the top level. */
export function histogram(values: Iterable<number>, levels = 256): number[] {
  const counts = new Array<number>(levels).fill(0);
  for (const value of values) counts[Math.min(levels - 1, Math.round(value))]++;
  return counts;
}

/**
 * Solves a small linear system (Gaussian elimination with partial pivoting); undefined when it has no single
 * solution.
 */
export function solve(
  matrix: readonly (readonly number[])[],
  vector: readonly number[],
): number[] | undefined {
  const n = vector.length;
  const rows = matrix.map((row, i) => [...row, vector[i]]);
  for (let column = 0; column < n; column++) {
    let pivot = column;
    for (let row = column + 1; row < n; row++)
      // Stryker disable next-line EqualityOperator: between two pivots of the same size either is as good
      if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column]))
        pivot = row;
    if (Math.abs(rows[pivot][column]) < 1e-12) return undefined;
    [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
    for (let row = column + 1; row < n; row++) {
      const factor = rows[row][column] / rows[column][column];
      for (let k = column; k <= n; k++)
        rows[row][k] -= factor * rows[column][k];
    }
  }
  // Back from the last row: each unknown from those after it, which are already in the solution.
  const solution: number[] = [];
  for (let row = n - 1; row >= 0; row--) {
    let value = rows[row][n];
    for (let k = row + 1; k < n; k++)
      value -= rows[row][k] * solution[k - row - 1];
    solution.unshift(value / rows[row][row]);
  }
  return solution;
}

/** The terms of a quadratic surface at (x, y): 1, x, y, x², xy, y². */
export function quadraticTerms(x: number, y: number): number[] {
  return [1, x, y, x * x, x * y, y * y];
}

/**
 * The quadratic surface that fits the samples best (least squares): how light falls across a table, from a lamp to
 * one side and darker corners. Undefined when the samples cannot fix one (too few, or all in a line).
 */
export function fitQuadratic(
  xs: readonly number[],
  ys: readonly number[],
  values: readonly number[],
): number[] | undefined {
  const normal = Array.from({ length: 6 }, () => new Array<number>(6).fill(0));
  const right = new Array<number>(6).fill(0);
  xs.forEach((x, i) => {
    const terms = quadraticTerms(x, ys[i]);
    for (let r = 0; r < 6; r++) {
      right[r] += terms[r] * values[i];
      for (let c = 0; c < 6; c++) normal[r][c] += terms[r] * terms[c];
    }
  });
  return solve(normal, right);
}

/** A fitted surface's value at (x, y). */
export function surfaceAt(
  coefficients: readonly number[],
  x: number,
  y: number,
): number {
  return quadraticTerms(x, y).reduce(
    (sum, term, i) => sum + term * coefficients[i],
    0,
  );
}

/** The median of a list (the upper one of the two middle values); NaN for none. */
export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length === 0 ? NaN : sorted[sorted.length >> 1];
}

// Repeated attempts at an event with chance p per roll: the geometric distribution.

/** On average, how many rolls until the first success: 1/p. */
export function expectedAttempts(p: number): number {
  return p > 0 ? 1 / p : Infinity;
}

/** P(at least one success within n rolls) = 1 − (1 − p)ⁿ. */
export function successWithin(p: number, attempts: number): number {
  if (p >= 1) return attempts >= 1 ? 1 : 0;
  return 1 - (1 - p) ** attempts;
}

/** The fewest rolls with at least `target` chance of a success: ⌈ln(1 − target) / ln(1 − p)⌉. */
export function attemptsFor(p: number, target: number): number {
  if (p <= 0) return Infinity;
  if (p >= 1 || target <= 0) return target <= 0 ? 0 : 1;
  // A hair of tolerance: 1 − (1 − ½)¹ is exactly ½, but the logarithms land a rounding error above 1.
  return Math.max(1, Math.ceil(Math.log(1 - target) / Math.log(1 - p) - 1e-9));
}

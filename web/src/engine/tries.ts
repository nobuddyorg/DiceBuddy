// Several hits over repeated tries: the binomial distribution, and its mirror, the negative binomial.

import type { Distribution } from './distribution';
import { attemptsFor } from './until';

/** A chance counts as reached up to a rounding error, as in attemptsFor. */
const TOLERANCE = 1e-12;

/** The tries search stops here: past a million tries the answer is "a lot" whatever the exact number. */
export const MAX_TRIES = 1_000_000;

/**
 * How many hits n tries give, each a hit with chance p: P(K = k) = C(n, k) · pᵏ · (1 − p)ⁿ⁻ᵏ. Worked out from the most
 * likely count outwards with the ratio of neighbours, P(k + 1) / P(k) = (n − k) / (k + 1) · p / (1 − p), then scaled to
 * sum to 1, so a thousand tries neither overflow the binomial coefficients nor underflow (1 − p)ⁿ.
 */
export function binomial(tries: number, p: number): Distribution {
  const n = Math.max(0, Math.floor(tries));
  const probabilities = new Array<number>(n + 1).fill(0);
  if (p <= 0) {
    probabilities[0] = 1;
    return { min: 0, probabilities };
  }
  if (p >= 1) {
    probabilities[n] = 1;
    return { min: 0, probabilities };
  }
  const mode = Math.min(n, Math.floor((n + 1) * p));
  const odds = p / (1 - p);
  probabilities[mode] = 1;
  for (let k = mode; k < n; k++)
    probabilities[k + 1] = (probabilities[k] * (n - k) * odds) / (k + 1);
  for (let k = mode; k > 0; k--)
    probabilities[k - 1] = (probabilities[k] * k) / ((n - k + 1) * odds);
  // Added from the smallest up, so the rounding of the total does not depend on where the tiny ends are.
  const total = [...probabilities]
    .sort((a, b) => a - b)
    .reduce((s, x) => s + x, 0);
  for (let k = 0; k <= n; k++) probabilities[k] /= total;
  return { min: 0, probabilities };
}

/**
 * The fewest tries for at least `hits` hits with at least `target` chance. One hit: ⌈ln(1 − target) / ln(1 − p)⌉
 * (attemptsFor). More: the chance that the hits-th hit comes on try n is C(n − 1, hits − 1) · pʰⁱᵗˢ · (1 − p)ⁿ⁻ʰⁱᵗˢ
 * (negative binomial), added up try by try in logarithms, so small chances do not underflow; Infinity past MAX_TRIES.
 */
export function triesFor(p: number, hits: number, target: number): number {
  if (hits <= 0 || target <= 0) return 0;
  if (p <= 0) return Infinity;
  if (hits === 1) {
    const tries = attemptsFor(p, target);
    return tries > MAX_TRIES ? Infinity : tries;
  }
  if (p >= 1) return hits;
  const logMiss = Math.log1p(-p);
  // log P(the hits-th hit comes on try n), starting at n = hits: pʰⁱᵗˢ.
  let log = hits * Math.log(p);
  let chance = 0;
  for (let n = hits; n <= MAX_TRIES; n++) {
    chance += Math.exp(log);
    if (chance >= target - TOLERANCE) return n;
    // From try n to n + 1: C(n, hits − 1) / C(n − 1, hits − 1) = n / (n − hits + 1), and one more miss.
    log += Math.log(n / (n - hits + 1)) + logMiss;
  }
  return Infinity;
}

/** On average, how many tries until the hits-th hit: hits / p. */
export function expectedTries(p: number, hits: number): number {
  return p > 0 ? hits / p : Infinity;
}

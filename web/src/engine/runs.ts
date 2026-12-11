/**
 * Runs of successes in a sequence of independent trials: "eight rolls in a row above the average". The chance of a
 * run is not pᵏ: in a session of n rolls there are many places a run of k could start, and they overlap. The exact
 * figure comes from a small Markov chain over the length of the current run.
 */

/** The longest run of `true` in the flags: its length and where it starts (the first of equally long runs). */
export interface Run {
  readonly start: number;
  readonly length: number;
}

export function longestRun(flags: readonly boolean[]): Run {
  let best: Run = { start: 0, length: 0 };
  let start = 0;
  flags.forEach((flag, index) => {
    if (!flag) {
      start = index + 1;
      return;
    }
    const length = index - start + 1;
    if (length > best.length) best = { start, length };
  });
  return best;
}

/**
 * P(at least one run of `length` or more successes in a row) for independent trials with success chances p₁ … pₙ.
 * The chances may differ from trial to trial: a session mixes pools, and each roll has its own chance of landing above
 * its average. The chain's state is the length of the current run (0 … length − 1); a run that reaches `length` is
 * absorbed and its mass added up directly, rather than taken as 1 − (what is left), so a chance of 10⁻¹² keeps its
 * digits. O(n · length).
 */
export function runProbability(
  chances: readonly number[],
  length: number,
): number {
  if (length <= 0) return 1;
  let state = new Array<number>(length).fill(0);
  state[0] = 1;
  let reached = 0;
  for (const p of chances) {
    const next = new Array<number>(length).fill(0);
    for (let current = 0; current < length; current++) {
      const mass = state[current];
      next[0] += mass * (1 - p);
      if (current + 1 === length) reached += mass * p;
      else next[current + 1] += mass * p;
    }
    state = next;
  }
  return Math.min(1, reached);
}

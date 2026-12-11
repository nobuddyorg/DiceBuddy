import { uniformInt, type RandomSource } from '@/engine/random';

/** What a round decides: who starts, the whole turn order, or teams. */
export type PickMode = 'start' | 'order' | 'teams';

export const PICK_MODES: readonly PickMode[] = ['start', 'order', 'teams'];

export const MIN_TEAMS = 2;
export const MAX_TEAMS = 4;

/** The index of the start player among `n`, every one equally likely (rejection sampling, no modulo bias). */
export function pickOne(source: RandomSource, n: number): number {
  return uniformInt(source, n);
}

/**
 * A turn order for `n` players: a uniformly random permutation of 0…n−1 (Fisher–Yates, each swap drawn with
 * `uniformInt`), so each of the n! orders is equally likely. Position 0 starts.
 */
export function pickOrder(source: RandomSource, n: number): number[] {
  if (!Number.isInteger(n) || n < 1) throw new RangeError('n must be ≥ 1');
  const order = Array.from({ length: n }, (_, index) => index);
  for (let last = n - 1; last > 0; last--) {
    const other = uniformInt(source, last + 1);
    [order[last], order[other]] = [order[other], order[last]];
  }
  return order;
}

/**
 * Teams for `n` players: the team number (0-based) of each player. A random order dealt round-robin, so the teams
 * differ in size by at most one and every split of that shape is equally likely.
 */
export function pickTeams(
  source: RandomSource,
  n: number,
  teams: number,
): number[] {
  if (!Number.isInteger(teams) || teams < 1)
    throw new RangeError('teams must be ≥ 1');
  const order = pickOrder(source, n);
  const team = new Array<number>(n);
  order.forEach((player, position) => {
    team[player] = position % teams;
  });
  return team;
}

/** A decided round: positions are player indices; `order[0]` starts. */
export interface Outcome {
  readonly mode: PickMode;
  /** Player indices in turn order; in start mode only the first counts, the rest follow in a random order. */
  readonly order: readonly number[];
  /** In teams mode, the team of each player (by player index). */
  readonly teams?: readonly number[];
}

/** Decides a round for `n` players in the given mode. */
export function decide(
  source: RandomSource,
  n: number,
  mode: PickMode,
  teamCount = MIN_TEAMS,
): Outcome {
  if (mode === 'start') {
    const first = pickOne(source, n);
    return {
      mode,
      order: [
        first,
        ...Array.from({ length: n }, (_, index) => index).filter(
          (index) => index !== first,
        ),
      ],
    };
  }
  if (mode === 'order') return { mode, order: pickOrder(source, n) };
  const teams = pickTeams(source, n, Math.min(teamCount, n));
  return {
    mode,
    order: Array.from({ length: n }, (_, index) => index),
    teams,
  };
}

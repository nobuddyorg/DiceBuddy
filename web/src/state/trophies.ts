import {
  entrySign,
  faceList,
  poolModifier,
  standardDie,
  type Die,
  type PoolEntry,
} from '@/engine/dice';
import {
  maxValue,
  numericSumDistribution,
  probabilityAtLeast,
  probabilityAtMost,
  summarize,
  type Distribution,
} from '@/engine/distribution';
import { formatPool } from '@/engine/notation';
import { rarity, totalOdds } from '@/engine/odds';
import { longestRun, runProbability } from '@/engine/runs';
import { sequentialTest } from '@/engine/sequential';
import type {
  NamedDieRecord,
  PlayerRecord,
  RollRecord,
  SessionRecord,
} from '@/storage/schema';

import { BENCH_SIDES, labEntries } from './fairness';
import { MIN_SESSION_ROLLS, playRolls } from './longTerm';
import { scoredRolls } from './rolls';

/*
 * The trophy cabinet: the rarest moments of the stored rolls, each with its exact chance. Nothing here is stored – the
 * moments are worked out from the rolls every time, so a deleted roll takes its moment with it and an export carries
 * the cabinet without a second copy.
 *
 * What counts: rolls of play sessions, shared ones included (they were rolled at the table, by the player they name),
 * as in the long-term statistics. Test bench rolls are about the die, not about luck, so they count only towards the
 * "looks fair" milestone. Hidden rolls stay secret: they never become a moment, add nothing to a session's sum, and a
 * streak stops at one. They still count as rolls for the milestones, as they do in the statistics.
 */

/** A moment is at least this rare: 1 in 100. */
export const MOMENT_THRESHOLD = 0.01;
/** All maximums or all minimums is a moment of its own from this many dice on; fewer are just a rare total. */
export const ALL_SAME_MIN_DICE = 3;
/** A streak is at least this many rolls in a row. */
export const MIN_STREAK = 5;
/**
 * A session's exact sum needs a distribution with as many values as its rolls can span. Beyond this many it would take
 * a phone too long, so such sessions are left out rather than given an approximate figure.
 */
export const MAX_SESSION_SPAN = 10_000;

export const ROLL_MILESTONES = [100, 1_000, 10_000, 100_000] as const;
export const SESSION_MILESTONES = [10, 100] as const;

export type Direction = 'high' | 'low';

interface MomentBase {
  /** Stable across visits: the roll's or the session's id, so a link can point at the moment. */
  readonly id: string;
  /** The exact chance of the moment, as explained per kind. */
  readonly probability: number;
  /** When it happened: the roll, or the streak's or session's last roll. */
  readonly time: number;
  readonly sessionId: string;
  /** The player whose rolls they all were; none when nobody, or several players, rolled them. */
  readonly player?: string;
  /** The pools rolled, in notation, each once. */
  readonly pools: readonly string[];
}

/** One roll: a rare total, P = min(P(X ≥ x), P(X ≤ x)), as the Roll page's "Rare!" callout and the rarest roll. */
export interface RollMoment extends MomentBase {
  /** All maximums (or minimums) on many dice is told apart from any other rare total; its chance is the same. */
  readonly kind: 'rareTotal' | 'allMax' | 'allMin';
  readonly rollId: string;
  readonly total: number;
  readonly direction: Direction;
  readonly dice: number;
}

/** A run of rolls above (or below) their average: P(a run this long anywhere in the session's rolls). */
export interface StreakMoment extends MomentBase {
  readonly kind: 'streak';
  readonly direction: Direction;
  readonly length: number;
  /** The session's rolls with a total that were not hidden: the trials the run could have happened in. */
  readonly rolls: number;
}

/** A session far above expectation: P(the session's rolls add up to this much or more). */
export interface SessionMoment extends MomentBase {
  readonly kind: 'session';
  readonly sum: number;
  readonly expected: number;
  readonly rolls: number;
}

export type Moment = RollMoment | StreakMoment | SessionMoment;

/** A probability with rounding forgiven: double tens on 2d10 come out as 0.010000000000000002 and are 1 in 100. */
function rareEnough(probability: number): boolean {
  // Stryker disable next-line EqualityOperator: no chance lands on exactly 1 % + 10⁻¹², so <= and < agree.
  return probability <= MOMENT_THRESHOLD + 1e-12;
}

/** The roll as a moment of its own, or undefined: hidden, without a total, or not rare enough. */
export function rollMoment(
  roll: RollRecord,
): Omit<RollMoment, 'player'> | undefined {
  const [scored] = roll.hidden ? [] : scoredRolls([roll]);
  if (!scored) return undefined;
  const { distribution, total } = scored;
  const tail = rarity(totalOdds(distribution, total));
  if (!rareEnough(tail.probability)) return undefined;
  // The highest total is only reached with every die on its highest face, the lowest with every die on its lowest.
  const many = roll.dice.length >= ALL_SAME_MIN_DICE;
  const kind =
    many && total === maxValue(distribution)
      ? 'allMax'
      : many && total === distribution.min
        ? 'allMin'
        : 'rareTotal';
  return {
    id: `roll-${roll.id}`,
    kind,
    probability: tail.probability,
    time: roll.time,
    sessionId: roll.sessionId,
    pools: [formatPool(roll.pool)],
    rollId: roll.id,
    total,
    direction: tail.direction,
    dice: roll.dice.length,
  };
}

/** A pool's average and what lies strictly above and below it, worked out once per distinct pool. */
interface Sides {
  readonly mean: number;
  /** The lowest total above the average and the highest below it. */
  readonly above: number;
  readonly below: number;
  readonly chanceAbove: number;
  readonly chanceBelow: number;
}

function sidesOf(
  distribution: Distribution,
  cache: Map<Distribution, Sides>,
): Sides {
  let sides = cache.get(distribution);
  // Stryker disable next-line ConditionalExpression: working the sides out again gives the same; the cache only saves the work.
  if (!sides) {
    const { mean } = summarize(distribution);
    // Whole totals only, with rounding forgiven: 6d6's mean of 21 comes out as 20.999999999999996, 10d6's 35 as
    // 35.00000000000002, and the average itself is neither above nor below.
    const above = Math.floor(mean + 1e-9) + 1;
    const below = Math.ceil(mean - 1e-9) - 1;
    sides = {
      mean,
      above,
      below,
      chanceAbove: probabilityAtLeast(distribution, above),
      chanceBelow: probabilityAtMost(distribution, below),
    };
    // Stryker disable next-line CallExpression: as above.
    cache.set(distribution, sides);
  }
  return sides;
}

interface Scored {
  readonly roll: RollRecord;
  readonly total: number;
  readonly distribution: Distribution;
  readonly sides: Sides;
}

/** Player names by id; a roll without a player looks up undefined, which names nobody. */
type Names = ReadonlyMap<string | undefined, string>;

/** The one player all the rolls belong to, if there is one. */
function onlyPlayer(
  rolls: readonly RollRecord[],
  names: Names,
): string | undefined {
  const [first] = rolls;
  return rolls.every((roll) => roll.playerId === first.playerId)
    ? names.get(first.playerId)
    : undefined;
}

function poolsOf(rolls: readonly RollRecord[]): string[] {
  return [...new Set(rolls.map((roll) => formatPool(roll.pool)))];
}

/** The longest run above (or below) the average in a session, if it is long and rare enough. */
function streak(
  sessionId: string,
  sequence: readonly (Scored | undefined)[],
  direction: Direction,
  names: Names,
): StreakMoment | undefined {
  const high = direction === 'high';
  // A hidden roll or one without a total is a trial that cannot continue the run.
  const flags = sequence.map((scored) =>
    scored === undefined
      ? false
      : high
        ? scored.total >= scored.sides.above
        : scored.total <= scored.sides.below,
  );
  const chances = sequence.map((scored) =>
    scored === undefined
      ? 0
      : high
        ? scored.sides.chanceAbove
        : scored.sides.chanceBelow,
  );
  const run = longestRun(flags);
  if (run.length < MIN_STREAK) return undefined;
  const probability = runProbability(chances, run.length);
  if (!rareEnough(probability)) return undefined;
  const rolls = sequence
    .slice(run.start, run.start + run.length)
    .map((scored) => (scored as Scored).roll);
  const player = onlyPlayer(rolls, names);
  return {
    id: `streak-${direction}-${sessionId}`,
    kind: 'streak',
    probability,
    time: rolls[rolls.length - 1].time,
    sessionId,
    ...(player === undefined ? {} : { player }),
    pools: poolsOf(rolls),
    direction,
    length: run.length,
    rolls: sequence.filter((scored) => scored !== undefined).length,
  };
}

/** The session's visible rolls added up, if that sum is rare enough above its expectation. */
function sessionSum(
  sessionId: string,
  scored: readonly Scored[],
  names: Names,
): SessionMoment | undefined {
  if (scored.length < MIN_SESSION_ROLLS) return undefined;
  const sum = scored.reduce((total, s) => total + s.total, 0);
  const expected = scored.reduce((total, s) => total + s.sides.mean, 0);
  const span = scored.reduce(
    (total, s) => total + s.distribution.probabilities.length - 1,
    0,
  );
  // A sum at or below its expectation is no moment by definition; with any real dice its chance is far above 1 in 100
  // anyway, so the check only saves working its distribution out.
  // Stryker disable next-line ConditionalExpression,EqualityOperator: see above.
  if (sum <= expected || span > MAX_SESSION_SPAN) return undefined;
  // Every die of every roll in one pool, and every modifier in one: its total is the session's sum. Same dice merge, so
  // 300 rolls of 2d6 are 600d6; dice taken away (1d20-1d4) stay apart from the same dice added.
  const entries = new Map<string, PoolEntry>();
  let modifier = 0;
  for (const { roll } of scored) {
    modifier += poolModifier(roll.pool);
    for (const entry of roll.pool.entries) {
      const key = `${entrySign(entry)}${entry.die.id}${faceList(entry.die.faces)}`;
      entries.set(key, {
        die: entry.die,
        count: (entries.get(key)?.count ?? 0) + entry.count,
        ...(entry.negative ? { negative: true } : {}),
      });
    }
  }
  const distribution = numericSumDistribution({
    entries: [...entries.values()],
    modifier,
  });
  const probability = probabilityAtLeast(distribution, sum);
  if (!rareEnough(probability)) return undefined;
  const rolls = scored.map((s) => s.roll);
  const player = onlyPlayer(rolls, names);
  return {
    id: `session-${sessionId}`,
    kind: 'session',
    probability,
    time: rolls[rolls.length - 1].time,
    sessionId,
    ...(player === undefined ? {} : { player }),
    pools: poolsOf(rolls),
    sum,
    expected,
    rolls: scored.length,
  };
}

export interface CabinetData {
  readonly rolls: readonly RollRecord[];
  readonly sessions: readonly SessionRecord[];
  readonly players: readonly PlayerRecord[];
  readonly dice: readonly NamedDieRecord[];
}

/** Every moment of the stored rolls, the rarest first (the earlier first among equally rare ones). */
export function moments(data: CabinetData): Moment[] {
  const names: Names = new Map(data.players.map((p) => [p.id, p.name.trim()]));
  const play = playRolls(data.rolls, data.sessions).sort(
    (a, b) => a.time - b.time,
  );
  const found: Moment[] = [];
  const cache = new Map<Distribution, Sides>();
  const bySession = new Map<string, (Scored | undefined)[]>();
  for (const roll of play) {
    const single = rollMoment(roll);
    if (single) {
      const player = names.get(roll.playerId);
      found.push(player === undefined ? single : { ...single, player });
    }
    const [scored] = roll.hidden ? [] : scoredRolls([roll]);
    const sequence = bySession.get(roll.sessionId) ?? [];
    sequence.push(
      scored && { ...scored, sides: sidesOf(scored.distribution, cache) },
    );
    bySession.set(roll.sessionId, sequence);
  }
  for (const [sessionId, sequence] of bySession) {
    for (const direction of ['high', 'low'] as const) {
      const run = streak(sessionId, sequence, direction, names);
      if (run) found.push(run);
    }
    const scored = sequence.filter((s): s is Scored => s !== undefined);
    const session = sessionSum(sessionId, scored, names);
    if (session) found.push(session);
  }
  return found.sort((a, b) => a.probability - b.probability || a.time - b.time);
}

/** The order of magnitude a moment reached: 100 for 1 in 100 to 1 in 999, 1,000 from 1 in 1,000, and so on. */
export function momentTier(probability: number): number {
  // Rounding forgiven: 0.1³ is 0.0010000000000000002, and still 1 in 1,000.
  return 10 ** Math.floor(Math.log10(1 / probability) + 1e-9);
}

export type Milestone =
  | {
      readonly kind: 'rolls' | 'sessions';
      readonly id: string;
      readonly count: number;
      readonly time: number;
    }
  | {
      readonly kind: 'fairDie';
      readonly id: string;
      /** The die's name, or its notation for a standard die. */
      readonly die: string;
      readonly results: number;
      readonly time: number;
    };

/** The dice a fairness test can have run for: the named dice and the standard dice of the test bench. */
function testedDice(data: CabinetData): Die[] {
  const named = data.dice.map((record) => ({
    id: record.id,
    name: record.name,
    faces: record.faces,
  }));
  return [...named, ...BENCH_SIDES.map(standardDie)];
}

/**
 * The quiet milestones: the 100th, 1,000th … roll, the 10th and 100th session, and each die that looks fair on the test
 * bench (the lab's own verdict, at its default tolerance). Only what was reached; nothing about what comes next.
 */
export function milestones(data: CabinetData): Milestone[] {
  const play = playRolls(data.rolls, data.sessions).sort(
    (a, b) => a.time - b.time,
  );
  const found: Milestone[] = ROLL_MILESTONES.filter(
    (count) => count <= play.length,
  ).map((count) => ({
    kind: 'rolls',
    id: `rolls-${count}`,
    count,
    time: play[count - 1].time,
  }));
  // A session counts from its first roll on.
  const starts = [
    ...new Map(
      [...play].reverse().map((roll) => [roll.sessionId, roll.time]),
    ).values(),
  ].sort((a, b) => a - b);
  for (const count of SESSION_MILESTONES)
    if (count <= starts.length)
      found.push({
        kind: 'sessions',
        id: `sessions-${count}`,
        count,
        time: starts[count - 1],
      });
  for (const die of testedDice(data)) {
    const faces = die.faces.length;
    // A test needs two faces; a die without results is still "keep rolling", never fair.
    if (faces < 2) continue;
    const entries = labEntries(die, data.rolls, data.sessions).filter(
      (entry) => entry.faceIndex < faces,
    );
    // Stryker disable next-line ConditionalExpression: without results the verdict is "keep rolling" all the same; this only saves the test's work.
    if (entries.length === 0) continue;
    // At the lab's default tolerance, as the test bench opens.
    const report = sequentialTest(
      entries.map((entry) => entry.faceIndex),
      faces,
    );
    if (report.verdict === 'looksFair')
      found.push({
        kind: 'fairDie',
        id: `fair-${die.id}`,
        die: die.name ?? die.id,
        results: entries.length,
        time: entries[entries.length - 1].time,
      });
  }
  return found.sort((a, b) => a.time - b.time);
}

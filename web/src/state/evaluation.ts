import { isNumericDie } from '@/engine/dice';
import { dieDistribution } from '@/engine/distribution';
import {
  luckCurve,
  sessionLuck,
  type CurvePoint,
  type ScoredRoll,
  type SessionLuck,
} from '@/engine/luck';
import type { PlayerRecord, RollRecord } from '@/storage/schema';

import { honestRolls, scoredRolls } from './rolls';

export interface PlayerLuck {
  readonly player: PlayerRecord;
  readonly luck: SessionLuck;
}

/** Luck per player, over the numeric rolls attributed to them. */
export function playerLuck(
  rolls: readonly RollRecord[],
  players: readonly PlayerRecord[],
): PlayerLuck[] {
  const scored = scoredRolls(rolls);
  return players.map((player) => ({
    player,
    luck: sessionLuck(scored.filter((s) => s.roll.playerId === player.id)),
  }));
}

/** The player with the highest luck percentile among those who rolled; undefined with fewer than two such players. */
export function luckyOne(lucks: readonly PlayerLuck[]): PlayerLuck | undefined {
  const rolled = lucks.filter((entry) => entry.luck.rolls > 0);
  if (rolled.length < 2) return undefined;
  return rolled.reduce((best, entry) =>
    entry.luck.percentile > best.luck.percentile ? entry : best,
  );
}

export interface CurveSeries {
  readonly key: string;
  readonly points: readonly (CurvePoint & {
    readonly roll: RollRecord;
    readonly sessionIndex: number;
  })[];
}

/** The luck curve for all rolls, and one per player: each player's line steps at their own rolls, on the session's roll axis. */
export function curves(
  rolls: readonly RollRecord[],
  players: readonly PlayerRecord[],
): { all: CurveSeries; perPlayer: CurveSeries[] } {
  const scored = scoredRolls(rolls);
  const indexOf = new Map(scored.map((s, index) => [s.roll.id, index + 1]));
  const build = (key: string, subset: typeof scored): CurveSeries => ({
    key,
    points: luckCurve(subset).map((point, i) => ({
      ...point,
      roll: subset[i].roll,
      sessionIndex: indexOf.get(subset[i].roll.id) as number,
    })),
  });
  return {
    all: build('all', scored),
    perPlayer: players.map((player) =>
      build(
        player.id,
        scored.filter((s) => s.roll.playerId === player.id),
      ),
    ),
  };
}

/** Every face a named (or any) die showed, as single-die rolls: what per-die luck and fairness are computed from; steered rolls are left out. */
export function dieOutcomes(
  rolls: readonly RollRecord[],
  dieId: string,
  source?: RollRecord['source'],
) {
  return honestRolls(rolls).flatMap((roll) => {
    if (source !== undefined && roll.source !== source) return [];
    const dice = roll.pool.entries.flatMap((entry) =>
      Array.from({ length: entry.count }, () => entry.die),
    );
    return roll.dice.flatMap((outcome, index) =>
      outcome.dieId === dieId ? [{ roll, die: dice[index], outcome }] : [],
    );
  });
}

/** The luck of one die across rolls: each face scored against that die alone. Symbol dice have none. */
export function dieLuck(
  rolls: readonly RollRecord[],
  dieId: string,
): SessionLuck | undefined {
  const outcomes = dieOutcomes(rolls, dieId);
  if (outcomes.length === 0 || !isNumericDie(outcomes[0].die)) return undefined;
  const distribution = dieDistribution(outcomes[0].die);
  const scored: ScoredRoll[] = outcomes.map(({ outcome }) => ({
    total: outcome.face as number,
    distribution,
  }));
  return sessionLuck(scored);
}

/** A named die is suggested for jail after enough rolls with luck this low. */
export const JAIL_MIN_ROLLS = 10;
export const JAIL_PERCENTILE = 0.1;

export function jailSuggestions(
  rolls: readonly RollRecord[],
  dice: readonly { id: string; jailed: boolean }[],
) {
  return dice.flatMap((die) => {
    if (die.jailed) return [];
    const luck = dieLuck(rolls, die.id);
    return luck &&
      luck.rolls >= JAIL_MIN_ROLLS &&
      // Stryker disable next-line EqualityOperator: Φ(z) of a die's rolls never lands on exactly 0.1.
      luck.percentile < JAIL_PERCENTILE
      ? [{ dieId: die.id, luck }]
      : [];
  });
}

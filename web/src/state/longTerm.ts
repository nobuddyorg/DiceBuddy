import { sessionLuck, type SessionLuck } from '@/engine/luck';
import type { PlayerRecord, RollRecord, SessionRecord } from '@/storage/schema';

import { rarestRoll } from './card';
import { dieLuck } from './evaluation';
import { honestRolls, scoredRolls } from './rolls';

export interface AllTime {
  readonly sessions: number;
  readonly rolls: number;
  readonly luck: SessionLuck;
  readonly rarest: ReturnType<typeof rarestRoll>;
}

/** Only rolls of play sessions count: the test bench is about the die, not about luck. */
export function playRolls(
  rolls: readonly RollRecord[],
  sessions: readonly SessionRecord[],
): RollRecord[] {
  const play = new Set(
    sessions.filter((s) => s.kind === 'play').map((s) => s.id),
  );
  return rolls.filter((roll) => play.has(roll.sessionId));
}

export function allTime(
  rolls: readonly RollRecord[],
  sessions: readonly SessionRecord[],
): AllTime {
  const play = playRolls(rolls, sessions);
  return {
    sessions: sessions.filter((s) => s.kind === 'play').length,
    rolls: honestRolls(play).length,
    luck: sessionLuck(scoredRolls(play)),
    rarest: rarestRoll(play),
  };
}

/** Luck per player across sessions; players are per session, so the same name is the same person. */
export function luckByPlayerName(
  rolls: readonly RollRecord[],
  players: readonly PlayerRecord[],
): { name: string; luck: SessionLuck }[] {
  const nameOf = new Map(players.map((p) => [p.id, p.name.trim()]));
  const byName = new Map<string, { name: string; rolls: RollRecord[] }>();
  for (const roll of rolls) {
    const name =
      // Stryker disable next-line ConditionalExpression: the map has no name under undefined either; the check is for the types.
      roll.playerId === undefined ? undefined : nameOf.get(roll.playerId);
    if (!name) continue;
    const key = name.toLowerCase();
    const entry = byName.get(key) ?? { name, rolls: [] };
    entry.rolls.push(roll);
    byName.set(key, entry);
  }
  return [...byName.values()]
    .map((entry) => ({
      name: entry.name,
      luck: sessionLuck(scoredRolls(entry.rolls)),
    }))
    .filter((entry) => entry.luck.rolls > 0)
    .sort((a, b) => b.luck.percentile - a.luck.percentile);
}

export function luckByDie(
  rolls: readonly RollRecord[],
  dice: readonly { id: string; name: string }[],
) {
  return dice.flatMap((die) => {
    const luck = dieLuck(rolls, die.id);
    return luck ? [{ die, luck }] : [];
  });
}

export function years(rolls: readonly RollRecord[]): number[] {
  return [
    ...new Set(rolls.map((roll) => new Date(roll.time).getFullYear())),
  ].sort((a, b) => b - a);
}

/** Rolls per month (0 = January) of a year. */
export function rollsPerMonth(
  rolls: readonly RollRecord[],
  year: number,
): number[] {
  const months = new Array<number>(12).fill(0);
  for (const roll of rolls) {
    const date = new Date(roll.time);
    if (date.getFullYear() === year) months[date.getMonth()]++;
  }
  return months;
}

/** A session needs this many scored rolls before it competes for luckiest or unluckiest. */
export const MIN_SESSION_ROLLS = 5;

export function sessionExtremes(
  rolls: readonly RollRecord[],
  sessions: readonly SessionRecord[],
  year: number,
) {
  const ranked = sessions
    .filter((s) => s.kind === 'play')
    .map((session) => ({
      session,
      luck: sessionLuck(
        scoredRolls(
          rolls.filter(
            (r) =>
              r.sessionId === session.id &&
              new Date(r.time).getFullYear() === year,
          ),
        ),
      ),
    }))
    .filter((entry) => entry.luck.rolls >= MIN_SESSION_ROLLS)
    .sort((a, b) => b.luck.percentile - a.luck.percentile);
  if (ranked.length === 0) return undefined;
  return { luckiest: ranked[0], unluckiest: ranked[ranked.length - 1] };
}

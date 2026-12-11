import { sessionLuck, type SessionLuck } from '@/engine/luck';
import { formatPool } from '@/engine/notation';
import { tailProbability, totalOdds } from '@/engine/odds';
import type { PlayerRecord, RollRecord } from '@/storage/schema';

import { curves, luckyOne, playerLuck } from './evaluation';
import { honestRolls, scoredRolls } from './rolls';

export interface RarestRoll {
  readonly roll: RollRecord;
  readonly notation: string;
  readonly probability: number;
}

/** The roll with the smallest tail probability: the most extreme result of the session. */
export function rarestRoll(
  rolls: readonly RollRecord[],
): RarestRoll | undefined {
  let best: RarestRoll | undefined;
  for (const scored of scoredRolls(rolls)) {
    const probability = tailProbability(
      totalOdds(scored.distribution, scored.total),
    );
    if (!best || probability < best.probability)
      best = {
        roll: scored.roll,
        notation: formatPool(scored.roll.pool),
        probability,
      };
  }
  return best;
}

export interface CardData {
  readonly rolls: number;
  readonly luck: SessionLuck;
  readonly luckyOne?: { readonly name: string; readonly percentile: number };
  readonly rarest?: RarestRoll;
  /** The luck curve, cumulative deviation per roll. */
  readonly curve: readonly number[];
  readonly band: readonly number[];
}

/** The key figures of a session, as the shareable card shows them. */
export function cardData(
  rolls: readonly RollRecord[],
  players: readonly PlayerRecord[],
): CardData {
  const lucky = luckyOne(playerLuck(rolls, players));
  const rarest = rarestRoll(rolls);
  const { all } = curves(rolls, players);
  return {
    rolls: honestRolls(rolls).length,
    luck: sessionLuck(scoredRolls(rolls)),
    ...(lucky
      ? {
          luckyOne: {
            name: lucky.player.name,
            percentile: lucky.luck.percentile,
          },
        }
      : {}),
    ...(rarest ? { rarest } : {}),
    curve: all.points.map((p) => p.cumulativeDeviation),
    band: all.points.map((p) => p.standardDeviation),
  };
}

import { expandPool, poolModifier, poolSigns } from '@/engine/dice';
import { dieNotation, formatPool } from '@/engine/notation';

import type { ExportData } from './schema';

const COLUMNS = [
  'session',
  'session_id',
  'roll_id',
  'time',
  'player',
  'pool',
  'die_index',
  'die_id',
  'die',
  'face',
  // The pool's flat modifier, 0 for none: a roll's total is its faces, each times its sign, plus this.
  'modifier',
  'total',
  'source',
  'hidden',
  // A game master's steered roll (issue #74): how it was steered, and for a fudged one the face the die really showed.
  'cheat',
  'original_face',
  // -1 for a die taken away from the total (the d4 of 1d20-1d4), else 1. Last, so the columns before keep their place.
  'sign',
];

/** One CSV field, quoted when it holds a separator, quote or line break; a leading =+-@ is defused against formula injection. */
export function csvField(value: string | number | boolean | undefined): string {
  if (value === undefined) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text) && typeof value === 'string') text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** One row per die per roll, so a spreadsheet can count faces directly. */
export function toCsv(
  data: Pick<ExportData, 'sessions' | 'rolls' | 'players'>,
  sessionId?: string,
): string {
  const sessions = new Map(data.sessions.map((s) => [s.id, s]));
  const players = new Map(data.players.map((p) => [p.id, p]));
  const rows = data.rolls
    .filter((roll) => sessionId === undefined || roll.sessionId === sessionId)
    .flatMap((roll) => {
      const dice = expandPool(roll.pool);
      const signs = poolSigns(roll.pool);
      return roll.dice.map((outcome, index) =>
        [
          sessions.get(roll.sessionId)?.name,
          roll.sessionId,
          roll.id,
          new Date(roll.time).toISOString(),
          // Stryker disable next-line ConditionalExpression: the map has no player under undefined either; the check is for the types.
          roll.playerId === undefined
            ? undefined
            : players.get(roll.playerId)?.name,
          formatPool(roll.pool),
          index + 1,
          outcome.dieId,
          dice[index] ? dieNotation(dice[index]) : undefined,
          outcome.face,
          poolModifier(roll.pool),
          roll.total,
          roll.source,
          roll.hidden,
          roll.cheat,
          roll.fudgedFrom?.[index].face,
          signs[index],
        ]
          .map(csvField)
          .join(','),
      );
    });
  return [COLUMNS.join(','), ...rows].join('\r\n') + '\r\n';
}

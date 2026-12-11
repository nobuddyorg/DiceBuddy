'use client';

import { poolModifier } from '@/engine/dice';
import { dieNotation } from '@/engine/notation';
import { useI18n } from '@/i18n/useI18n';
import { formatModifierTerm, formatNumber } from '@/lib/format';
import { diceGroups, showGrouped } from '@/state/rolls';
import type { RollRecord } from '@/storage/schema';

/**
 * A roll in one line: "[3, 5] = 8", or for a big or mixed roll its subtotals per kind of die, "17 + 1,183 + 214 =
 * 1,414", with every die's face one tap away instead of 47 numbers in a row. A modifier is the last term: "[6, 7] + 1 =
 * 14".
 */
export function RollFaces({ roll }: { roll: RollRecord }) {
  const { t, locale } = useI18n();
  const groups = diceGroups(roll);
  const faces = (dice: RollRecord['dice']) =>
    dice.map((die) => String(die.face)).join(', ');
  const modifier = formatModifierTerm(poolModifier(roll.pool), locale);
  if (!showGrouped(roll.pool) || roll.total === undefined) {
    return (
      <span className="tabular" data-testid="roll-faces">
        [{faces(roll.dice)}]{modifier}
        {roll.total !== undefined && <strong> = {roll.total}</strong>}
      </span>
    );
  }
  return (
    <>
      <span className="tabular" data-testid="roll-subtotals">
        {(groups.length > 1 || modifier !== '') && (
          <>
            {'→ '}
            {groups
              .map((group) => formatNumber(group.subtotal ?? 0, locale))
              .join(' + ')}
            {modifier}
          </>
        )}
        <strong>
          {groups.length > 1 || modifier !== '' ? ' = ' : '→ '}
          {formatNumber(roll.total, locale)}
        </strong>
      </span>
      <details className="basis-full text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none">
          {t('session.showDice')}
        </summary>
        <ul className="mt-1 space-y-0.5">
          {groups.map((group, index) => (
            <li key={`${group.entry.die.id}-${index}`}>
              <span className="font-mono">
                {group.entry.count}
                {dieNotation(group.entry.die)}
              </span>
              : [{faces(group.dice)}]
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

'use client';

import { useId } from 'react';

import { useI18n } from '@/i18n/useI18n';
import { useAppState } from '@/state/AppState';
import { collectionGroups, oneOf, setNotation } from '@/state/collection';

import { input, label } from '../ui/classes';

/**
 * Real dice from the collection: pick a set or a die, and the pool becomes it, so its results are entered against the
 * very dice they came from (their statistics and fairness tests build on them). Shown once the collection has a die.
 */
export function CollectionPick({
  notation,
  onPick,
}: {
  notation: string;
  onPick: (notation: string) => void;
}) {
  const { t } = useI18n();
  const app = useAppState();
  const id = useId();
  const groups = collectionGroups(app.diceSets, app.namedDice);
  const sets = groups.sets.flatMap(({ set, dice }) => {
    const pool = setNotation(dice);
    return pool ? [{ id: set.id, name: set.name, pool }] : [];
  });
  const dice = app.namedDice.filter((die) => !die.jailed);
  if (dice.length === 0) return null;
  const options = [
    ...sets.map((set) => set.pool),
    ...dice.map((die) => oneOf(die)),
  ];
  return (
    <div className="mb-4" data-testid="collection-pick">
      <label htmlFor={id} className={label}>
        {t('collection.pick')}
      </label>
      <select
        id={id}
        className={`${input} mt-1`}
        value={options.includes(notation) ? notation : ''}
        onChange={(event) => {
          if (event.target.value) onPick(event.target.value);
        }}
        data-testid="collection-pick-select"
      >
        <option value="">{t('collection.pickNone')}</option>
        {sets.length > 0 && (
          <optgroup label={t('collection.sets')}>
            {sets.map((set) => (
              <option key={set.id} value={set.pool}>
                {set.name}
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label={t('collection.dice')}>
          {dice.map((die) => (
            <option key={die.id} value={oneOf(die)}>
              {die.name}
            </option>
          ))}
        </optgroup>
      </select>
    </div>
  );
}

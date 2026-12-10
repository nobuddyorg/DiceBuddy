'use client';

import { useI18n } from '@/i18n/useI18n';
import { formatPercent } from '@/lib/format';
import { useAppState } from '@/state/AppState';
import {
  jailSuggestions,
  JAIL_MIN_ROLLS,
  JAIL_PERCENTILE,
} from '@/state/evaluation';

import { secondaryButton } from '../ui/classes';
import { Formula, InfoButton, Inputs } from '../ui/Info';

/** Named dice that let the table down this session, suggested for dice jail. Purely for fun. */
export function JailSuggestions() {
  const { t, locale } = useI18n();
  const app = useAppState();
  const suggestions = jailSuggestions(app.rolls, app.namedDice);
  if (suggestions.length === 0) return null;
  return (
    <ul className="space-y-2" data-testid="jail-suggestions">
      {suggestions.map(({ dieId, luck }) => {
        const die = app.namedDice.find((d) => d.id === dieId);
        if (!die) return null;
        return (
          <li
            key={dieId}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3"
            data-figure
          >
            <span>
              {t('jail.suggest', {
                name: die.name,
                percent: formatPercent(luck.percentile, locale),
              })}
            </span>
            <span className="flex items-center gap-2">
              <InfoButton title={t('jail.why')}>
                <p>{t('explain.jail')}</p>
                <Formula>{`n ≥ ${JAIL_MIN_ROLLS} ∧ Φ(Z) < ${formatPercent(JAIL_PERCENTILE, locale)}`}</Formula>
                <Inputs
                  rows={[
                    ['n', String(luck.rolls)],
                    ['Φ(Z)', formatPercent(luck.percentile, locale)],
                  ]}
                />
              </InfoButton>
              <button
                type="button"
                className={secondaryButton}
                onClick={() => void app.saveDie({ ...die, jailed: true })}
                data-testid="jail-suggested"
              >
                {t('jail.lockUp')}
              </button>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

'use client';

import { useState } from 'react';

import { notableDrought, DROUGHT_THRESHOLD } from '@/engine/notable';
import { useI18n } from '@/i18n/useI18n';
import { formatPercent } from '@/lib/format';
import { useAppState } from '@/state/AppState';
import { cachedSumDistribution, poolKey } from '@/state/rolls';

import { quietButton } from '../ui/classes';
import { Formula, InfoButton, Inputs } from '../ui/Info';

/** When a likely result has been missing unusually long, explains that dice have no memory. */
export function FallacyHint() {
  const { t, locale } = useI18n();
  const app = useAppState();
  const [dismissed, setDismissed] = useState<string>();
  const last = app.lastRoll;
  if (!app.settings.fallacyHint || !last) return null;
  const distribution = cachedSumDistribution(last.pool);
  if (!distribution) return null;
  const key = poolKey(last.pool);
  const totals = app.rolls
    .filter((roll) => poolKey(roll.pool) === key && roll.total !== undefined)
    .map((roll) => roll.total as number);
  const drought = notableDrought(totals, distribution);
  if (!drought) return null;
  const id = `${key}:${drought.value}:${totals.length - drought.missing}`;
  if (dismissed === id) return null;
  const chance = formatPercent(drought.probability, locale);

  return (
    <aside
      className="rounded-xl border border-accent bg-card bg-[linear-gradient(var(--color-accent),var(--color-accent))] bg-[length:3px_100%] bg-no-repeat p-4 pl-5"
      aria-label={t('fallacy.label')}
      data-testid="fallacy-hint"
    >
      <div className="flex items-start justify-between gap-2" data-figure>
        <p className="font-semibold">
          {t('fallacy.text', {
            value: drought.value,
            missing: drought.missing,
            chance,
          })}
        </p>
        <InfoButton title={t('fallacy.infoTitle')}>
          <p>{t('fallacy.explain')}</p>
          <Formula>{`P(next = ${drought.value}) = ${chance}`}</Formula>
          <Formula>{`P(${drought.missing} × not ${drought.value}) = (1 − p)^${drought.missing} = ${formatPercent(drought.droughtProbability, locale)}`}</Formula>
          <Inputs
            rows={[
              ['p', chance],
              [t('fallacy.missing'), String(drought.missing)],
              [
                t('fallacy.threshold'),
                formatPercent(DROUGHT_THRESHOLD, locale),
              ],
            ]}
          />
        </InfoButton>
      </div>
      <button
        type="button"
        className={`${quietButton} mt-2`}
        onClick={() => setDismissed(id)}
        data-testid="fallacy-dismiss"
      >
        {t('fallacy.dismiss')}
      </button>
    </aside>
  );
}

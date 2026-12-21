'use client';

import { formatPool } from '@/engine/notation';
import {
  formatModifier,
  hasNegativeDice,
  poolModifier,
  type Pool,
} from '@/engine/dice';
import type { TotalOdds } from '@/engine/odds';
import { oneIn } from '@/engine/odds';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatPercent } from '@/lib/format';

import { Formula, Inputs } from '../ui/Info';

/** How P(= x), P(≥ x) and P(≤ x) of a pool's total (or of a symbol count) were found. */
export function OddsExplanation({
  pool,
  odds,
  kind,
  what,
}: {
  pool: Pool;
  odds: TotalOdds;
  kind: 'exactly' | 'atLeast' | 'atMost';
  what: string;
}) {
  const { t, locale } = useI18n();
  const formula = {
    exactly: `P(X = ${odds.value})`,
    atLeast: `P(X ≥ ${odds.value}) = Σ P(X = k), k ≥ ${odds.value}`,
    atMost: `P(X ≤ ${odds.value}) = Σ P(X = k), k ≤ ${odds.value}`,
  }[kind];
  const value = odds[kind];
  return (
    <>
      <p>{t('explain.odds', { what })}</p>
      <Formula>{formula}</Formula>
      <p>{t('explain.convolution')}</p>
      {hasNegativeDice(pool) && <p>{t('explain.subtract')}</p>}
      {poolModifier(pool) !== 0 && (
        <p>
          {t('explain.modifier', {
            modifier: formatModifier(poolModifier(pool)),
          })}
        </p>
      )}
      <Inputs
        rows={[
          [t('explain.pool'), formatPool(pool)],
          [t('explain.value'), String(odds.value)],
          [t('explain.result'), formatPercent(value, locale)],
          [
            t('explain.oneIn'),
            value > 0 ? `1 : ${formatNumber(oneIn(value), locale)}` : '–',
          ],
        ]}
      />
    </>
  );
}

export function RandomSourceExplanation({
  sourceName,
}: {
  sourceName: string;
}) {
  const { t } = useI18n();
  return (
    <>
      <p>{t('explain.source', { source: sourceName })}</p>
      <Formula>
        {'limit = 2³² − (2³² mod n); draw x until x < limit; face = x mod n'}
      </Formula>
      <p>{t('explain.rejection')}</p>
    </>
  );
}

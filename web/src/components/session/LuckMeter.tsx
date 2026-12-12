'use client';

import type { SessionLuck } from '@/engine/luck';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatPercent, formatSigned } from '@/lib/format';

import { Figure, Formula, Inputs } from '../ui/Info';

export function LuckExplanation({ luck }: { luck: SessionLuck }) {
  const { t, locale } = useI18n();
  return (
    <>
      <p>{t('explain.luck')}</p>
      <Formula>{'uᵢ = P(X < xᵢ) + ½·P(X = xᵢ);  zᵢ = Φ⁻¹(uᵢ)'}</Formula>
      <Formula>{'Z = Σ zᵢ / √n;  luck = Φ(Z)'}</Formula>
      <p>{t('explain.luckMeaning')}</p>
      <Inputs
        rows={[
          [t('explain.rolls'), String(luck.rolls)],
          ['Z', formatNumber(luck.z, locale, 3)],
          ['Φ(Z)', formatPercent(luck.percentile, locale)],
        ]}
      />
    </>
  );
}

export function DeviationExplanation({ luck }: { luck: SessionLuck }) {
  const { t, locale } = useI18n();
  return (
    <>
      <p>{t('explain.deviation')}</p>
      <Formula>{'(1/n) · Σ (xᵢ − E[Xᵢ])'}</Formula>
      <Formula>{'(1/n) · Σ (xᵢ − E[Xᵢ]) / σᵢ'}</Formula>
      <Inputs
        rows={[
          [t('explain.rolls'), String(luck.rolls)],
          [t('explain.inPoints'), formatSigned(luck.averageDeviation, locale)],
          [
            t('explain.inSd'),
            `${formatSigned(luck.averageStandardised, locale)} σ`,
          ],
        ]}
      />
    </>
  );
}

/** How the rolls compare with chance: a gauge plus the two figures behind it. */
export function LuckMeter({
  luck,
  testId = 'luck-meter',
}: {
  luck: SessionLuck;
  testId?: string;
}) {
  const { t, tCount, locale } = useI18n();
  const percent = Math.round(luck.percentile * 100);
  return (
    <div className="space-y-3" data-testid={testId}>
      <div>
        <div
          role="meter"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-label={t('luck.meter')}
          className="relative h-4 rounded-full"
          style={{
            background:
              'linear-gradient(90deg, var(--series-2), var(--muted) 50%, var(--series-3))',
          }}
        >
          <span
            className="absolute top-1/2 h-6 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground ring-2 ring-card"
            style={{ left: `${luck.percentile * 100}%` }}
          />
        </div>
        <div className="mt-1 flex justify-between text-xs text-muted-foreground">
          <span>{t('luck.unlucky')}</span>
          <span>{t('luck.average')}</span>
          <span>{t('luck.lucky')}</span>
        </div>
      </div>
      <p className="font-semibold" data-testid={`${testId}-sentence`}>
        {luck.rolls === 0
          ? t('luck.noRolls')
          : tCount(
              luck.averageDeviation >= 0
                ? 'luck.sentenceAbove'
                : 'luck.sentenceBelow',
              // The form for the number as shown: 0.96 reads "1", and "1 point".
              Math.round(Math.abs(luck.averageDeviation) * 10) / 10,
              {
                deviation: formatNumber(
                  Math.abs(luck.averageDeviation),
                  locale,
                  1,
                ),
                // Mixed pools can disagree (far above on a wide pool, a bit below on 2d6): then the sign tells.
                sd:
                  luck.averageStandardised < 0 === luck.averageDeviation < 0
                    ? formatNumber(Math.abs(luck.averageStandardised), locale)
                    : formatSigned(luck.averageStandardised, locale),
                percent: formatPercent(luck.percentile, locale),
              },
            )}
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Figure
          label={t('luck.averageDeviation')}
          value={
            <>
              {formatSigned(luck.averageDeviation, locale, 1)}
              <span
                className="block text-sm font-medium text-muted-foreground"
                data-testid={`${testId}-sd`}
              >
                {formatSigned(luck.averageStandardised, locale)} σ
              </span>
            </>
          }
          infoTitle={t('luck.averageDeviation')}
          info={<DeviationExplanation luck={luck} />}
        />
        <Figure
          label={t('luck.percentile')}
          value={formatPercent(luck.percentile, locale)}
          infoTitle={t('luck.percentile')}
          info={<LuckExplanation luck={luck} />}
          testId={`${testId}-percentile`}
        />
      </div>
    </div>
  );
}

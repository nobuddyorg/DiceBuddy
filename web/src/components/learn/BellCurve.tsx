'use client';

import { useState } from 'react';

import { BarChart } from '@/components/charts/BarChart';
import { standardDie } from '@/engine/dice';
import { numericSumDistribution, summarize } from '@/engine/distribution';
import { normalDensity } from '@/engine/normal';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatPercent } from '@/lib/format';

import { Card } from '../ui/Card';
import { input, secondaryButton } from '../ui/classes';
import { Figure, Formula, Inputs } from '../ui/Info';
import { Switch } from '../ui/Switch';

const MAX_DICE = 30;

/** Add dice and watch the sum's distribution turn from flat into a bell: the central limit theorem. */
export function BellCurve() {
  const { t, locale } = useI18n();
  const [sides, setSides] = useState(6);
  const [count, setCount] = useState(1);
  const [overlay, setOverlay] = useState(true);
  const pool = { entries: [{ die: standardDie(sides), count }] };
  const distribution = numericSumDistribution(pool);
  const summary = summarize(distribution);

  return (
    <div className="space-y-4" data-testid="bell-curve">
      <Card title={t('bell.title')} headingLevel={3}>
        <p className="mb-3 text-sm">{t('bell.text')}</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm font-semibold">
            {t('bell.die')}
            <select
              className={`${input} mt-1 w-28`}
              value={sides}
              onChange={(event) => setSides(Number(event.target.value))}
              data-testid="bell-die"
            >
              {[4, 6, 8, 10, 12, 20].map((value) => (
                <option key={value} value={value}>
                  d{value}
                </option>
              ))}
            </select>
          </label>
          <div
            className="flex items-center gap-2"
            role="group"
            aria-label={t('bell.count')}
          >
            <button
              type="button"
              className={secondaryButton}
              onClick={() => setCount((n) => Math.max(1, n - 1))}
              disabled={count <= 1}
              aria-label={t('bell.remove')}
              data-testid="bell-remove"
            >
              −
            </button>
            <output
              className="min-w-16 text-center text-xl font-bold tabular"
              aria-live="polite"
              data-testid="bell-count"
            >
              {count}d{sides}
            </output>
            <button
              type="button"
              className={secondaryButton}
              onClick={() => setCount((n) => Math.min(MAX_DICE, n + 1))}
              disabled={count >= MAX_DICE}
              aria-label={t('bell.add')}
              data-testid="bell-add"
            >
              +
            </button>
          </div>
        </div>
        <Switch
          label={t('bell.overlay')}
          checked={overlay}
          onChange={setOverlay}
          testId="bell-overlay"
        />
      </Card>
      <Card
        title={t('bell.distribution', { pool: `${count}d${sides}` })}
        headingLevel={3}
      >
        <div className="mb-4 grid grid-cols-2 gap-3">
          <Figure
            label={t('calculator.mean')}
            value={formatNumber(summary.mean, locale)}
            infoTitle={t('calculator.mean')}
            info={
              <>
                <p>{t('explain.bellMean')}</p>
                <Formula>{`μ = n · (s + 1) / 2 = ${count} · ${sides + 1} / 2`}</Formula>
              </>
            }
          />
          <Figure
            label={t('calculator.sd')}
            value={formatNumber(summary.standardDeviation, locale)}
            infoTitle={t('calculator.sd')}
            info={
              <>
                <p>{t('explain.bellSd')}</p>
                <Formula>{`σ = √(n · (s² − 1) / 12) = √(${count} · ${sides * sides - 1} / 12)`}</Formula>
                <Inputs
                  rows={[
                    ['σ', formatNumber(summary.standardDeviation, locale, 3)],
                  ]}
                />
              </>
            }
          />
        </div>
        <BarChart
          title={t('bell.chart', { pool: `${count}d${sides}` })}
          description={t('bell.chartDescription')}
          bars={distribution.probabilities.map((probability, index) => ({
            label: String(distribution.min + index),
            value: probability,
            ...(overlay && summary.standardDeviation > 0
              ? {
                  expected: normalDensity(
                    distribution.min + index,
                    summary.mean,
                    summary.standardDeviation,
                  ),
                }
              : {}),
          }))}
          valueName={t('calculator.probability')}
          expectedName={t('bell.normal')}
          formatValue={(value) => formatPercent(value, locale)}
          testId="bell-chart"
        />
        <p className="mt-3 text-sm text-muted-foreground">
          {t(
            count === 1
              ? 'bell.flat'
              : count < 4
                ? 'bell.forming'
                : 'bell.bell',
          )}
        </p>
      </Card>
    </div>
  );
}

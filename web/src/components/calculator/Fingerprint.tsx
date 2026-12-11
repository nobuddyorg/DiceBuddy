'use client';

import { LineChart } from '@/components/charts/LineChart';
import type { Distribution } from '@/engine/distribution';
import {
  fingerprint,
  overlay,
  PERCENTILES,
  runs,
  type Fingerprint as Figures,
} from '@/engine/fingerprint';
import { formatPool } from '@/engine/notation';
import { useI18n } from '@/i18n/useI18n';
import {
  formatBin,
  formatNumber,
  formatPercent,
  formatSigned,
} from '@/lib/format';
import { cachedSumDistribution } from '@/state/rolls';

import { Card } from '../ui/Card';
import { Formula, InfoButton, Inputs } from '../ui/Info';
import type { Contender } from './HeadToHead';
import { LabBadge } from './LabBadge';

interface Profile {
  readonly index: number;
  readonly notation: string;
  readonly distribution: Distribution;
  readonly figures: Figures;
}

/** The shape figures, in the order of the table: each with its formula and how its value is written. */
const ROWS = [
  'mean',
  'sd',
  'skewness',
  'kurtosis',
  'entropy',
  'mode',
  'median',
] as const;
type Row = (typeof ROWS)[number];

const FORMULAS: Record<Row, string> = {
  mean: 'μ = Σ x · P(X = x)',
  sd: 'σ = √( Σ (x − μ)² · P(X = x) )',
  skewness: 'γ₁ = Σ (x − μ)³ · P(X = x) / σ³',
  kurtosis: 'γ₂ = Σ (x − μ)⁴ · P(X = x) / σ⁴ − 3',
  entropy: 'H = −Σ P(X = x) · log₂ P(X = x)',
  mode: 'mode = { x : P(X = x) is largest }',
  median: 'median = min { x : P(X ≤ x) ≥ ½ }',
};

const letter = (index: number) => String.fromCharCode(65 + index);

/**
 * Odds lab: each pool's full statistical profile – mean, spread, shape, surprise, mode, median and percentiles – exact
 * from its distribution, side by side for the Calculator's pools, with their distributions laid over each other.
 */
export function Fingerprint({
  contenders,
}: {
  contenders: readonly Contender[];
}) {
  const { t, locale } = useI18n();
  // Distributions come from the shared cache; the figures are two passes over them, cheap enough for every render.
  const profiles = contenders.flatMap(({ index, pool }): Profile[] => {
    const distribution = cachedSumDistribution(pool);
    return distribution
      ? [
          {
            index,
            notation: formatPool(pool),
            distribution,
            figures: fingerprint(distribution),
          },
        ]
      : [];
  });
  if (contenders.length === 0) return null;
  const percent = new Intl.NumberFormat(locale, { style: 'percent' });
  const name = (profile: Profile) =>
    t('calculator.poolLabel', { letter: letter(profile.index) });

  const value = (row: Row, figures: Figures): string => {
    switch (row) {
      case 'mean':
        return formatNumber(figures.mean, locale);
      case 'sd':
        return formatNumber(figures.standardDeviation, locale);
      case 'skewness':
        return figures.skewness === undefined
          ? '–'
          : formatSigned(figures.skewness, locale, 3);
      case 'kurtosis':
        return figures.excessKurtosis === undefined
          ? '–'
          : formatSigned(figures.excessKurtosis, locale, 3);
      case 'entropy':
        return t('oddsLab.fingerprint.bits', {
          value: formatNumber(figures.entropy, locale),
        });
      case 'mode':
        return runs(figures.modes)
          .map((run) => formatBin(run, locale))
          .join(', ');
      case 'median':
        return formatNumber(figures.median, locale);
    }
  };

  const inputs = (row: Row) => (
    <Inputs
      rows={profiles.map((profile) => [
        `${name(profile)} (${profile.notation})`,
        value(row, profile.figures),
      ])}
    />
  );

  return (
    <Card
      title={t('oddsLab.fingerprint.title')}
      headingLevel={3}
      testId="oddslab-fingerprint"
      actions={<LabBadge />}
    >
      {profiles.length === 0 ? (
        <p className="text-sm text-danger">
          {t('oddsLab.fingerprint.symbols')}
        </p>
      ) : (
        <div className="space-y-5">
          <p className="text-sm text-muted-foreground">
            {t('oddsLab.fingerprint.intro')}
          </p>
          {profiles.length < contenders.length && (
            <p className="text-sm text-muted-foreground">
              {t('oddsLab.fingerprint.skipped')}
            </p>
          )}
          <div className="overflow-x-auto">
            <table
              className="w-full text-sm tabular"
              data-testid="fingerprint-shape"
            >
              <caption className="sr-only">
                {t('oddsLab.fingerprint.shape')}
              </caption>
              <PoolHeads
                profiles={profiles}
                corner={t('oddsLab.fingerprint.figure')}
                name={name}
              />
              <tbody>
                {ROWS.map((row) => (
                  <tr
                    key={row}
                    className="border-t border-border"
                    data-figure
                    data-testid={`fingerprint-${row}`}
                  >
                    <th scope="row" className="py-1.5 pr-3 text-left">
                      <span className="flex items-center gap-2 font-medium">
                        <InfoButton title={t(`oddsLab.fingerprint.${row}`)}>
                          <p>{t(`explain.fingerprint.${row}`)}</p>
                          <Formula>{FORMULAS[row]}</Formula>
                          {inputs(row)}
                        </InfoButton>
                        {t(`oddsLab.fingerprint.${row}`)}
                      </span>
                    </th>
                    {profiles.map((profile) => (
                      <td
                        key={profile.index}
                        className="whitespace-nowrap px-2 py-1.5 text-right font-semibold"
                        data-testid={`fingerprint-${row}-${profile.index}`}
                      >
                        {value(row, profile.figures)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="overflow-x-auto" data-figure>
            <table
              className="w-full text-sm tabular"
              data-testid="fingerprint-percentiles"
            >
              <caption className="mb-1 text-left text-sm font-medium text-muted-foreground">
                <span className="flex items-center gap-2">
                  <InfoButton title={t('oddsLab.fingerprint.percentiles')}>
                    <p>{t('explain.fingerprint.percentile')}</p>
                    <Formula>{'x_p = min { x : P(X ≤ x) ≥ p }'}</Formula>
                    <Inputs
                      rows={profiles.map((profile) => [
                        `${name(profile)} (${profile.notation})`,
                        `${formatNumber(profile.figures.percentiles[0], locale)} … ${formatNumber(
                          profile.figures.percentiles[PERCENTILES.length - 1],
                          locale,
                        )}`,
                      ])}
                    />
                  </InfoButton>
                  {t('oddsLab.fingerprint.percentiles')}
                </span>
              </caption>
              <PoolHeads
                profiles={profiles}
                corner={t('oddsLab.fingerprint.percentile')}
                name={name}
              />
              <tbody>
                {PERCENTILES.map((p, row) => (
                  <tr key={p} className="border-t border-border">
                    <th scope="row" className="py-1 pr-3 text-left font-medium">
                      {percent.format(p)}
                    </th>
                    {profiles.map((profile) => (
                      <td
                        key={profile.index}
                        className="px-2 py-1 text-right"
                        data-testid={`fingerprint-p${Math.round(p * 100)}-${profile.index}`}
                      >
                        {formatNumber(profile.figures.percentiles[row], locale)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {profiles.length > 1 && <Overlay profiles={profiles} name={name} />}
        </div>
      )}
    </Card>
  );
}

/** The column heads: a pool's letter over its dice. */
function PoolHeads({
  profiles,
  corner,
  name,
}: {
  profiles: readonly Profile[];
  corner: string;
  name: (profile: Profile) => string;
}) {
  return (
    <thead className="text-xs text-muted-foreground">
      <tr>
        <th scope="col" className="py-1 pr-3 text-left font-semibold">
          {corner}
        </th>
        {profiles.map((profile) => (
          <th
            key={profile.index}
            scope="col"
            className="px-2 py-1 text-right font-semibold"
          >
            {name(profile)}
            <span className="block break-all font-mono font-normal">
              {profile.notation}
            </span>
          </th>
        ))}
      </tr>
    </thead>
  );
}

/** The pools' distributions on one axis; wide ones in round ranges of totals, each point the average chance in it. */
function Overlay({
  profiles,
  name,
}: {
  profiles: readonly Profile[];
  name: (profile: Profile) => string;
}) {
  const { t, locale } = useI18n();
  const { bins, curves } = overlay(
    profiles.map((profile) => profile.distribution),
  );
  const middle = (index: number) => (bins[index].from + bins[index].to) / 2;
  const labels = new Map(
    bins.map((bin, index) => [middle(index), formatBin(bin, locale)]),
  );
  const ranged = bins[0].to > bins[0].from;
  return (
    <LineChart
      title={t('oddsLab.fingerprint.chart')}
      description={t(
        ranged
          ? 'oddsLab.fingerprint.chartRanges'
          : 'oddsLab.fingerprint.chartDescription',
      )}
      series={profiles.map((profile, position) => ({
        name: t('common.labelled', {
          label: name(profile),
          value: profile.notation,
        }),
        style: profile.index,
        points: curves[position].flatMap((y, index) =>
          y === undefined ? [] : [{ x: middle(index), y }],
        ),
      }))}
      xName={t('oddsLab.fingerprint.total')}
      formatX={(x) => labels.get(x) ?? formatNumber(x, locale)}
      formatTick={(x) => formatNumber(x, locale)}
      formatY={(y) => formatPercent(y, locale)}
      zeroLine
      testId="fingerprint-chart"
    />
  );
}

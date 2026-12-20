'use client';

import { useState } from 'react';

import { BarChart } from '@/components/charts/BarChart';
import {
  LineChart,
  type Band,
  type Series,
} from '@/components/charts/LineChart';
import {
  binnedFrequencies,
  binsFor,
  type Bin,
  type BinFrequency,
} from '@/engine/bins';
import { summarize } from '@/engine/distribution';
import { sessionLuck } from '@/engine/luck';
import {
  droughts,
  extremes,
  frequencies,
  longestStreak,
  perValueMeaningful,
  PER_VALUE_MIN_PROBABILITY,
} from '@/engine/notable';
import { formatPool } from '@/engine/notation';
import { oneIn } from '@/engine/odds';
import { useI18n } from '@/i18n/useI18n';
import {
  formatBin,
  formatBinTick,
  formatExpectedCount,
  formatNumber,
  formatPercent,
  formatSigned,
} from '@/lib/format';
import { useAppState } from '@/state/AppState';
import { curves, luckyOne, playerLuck } from '@/state/evaluation';
import { cachedSumDistribution, rollsByPool, scoredRolls } from '@/state/rolls';

import { Card } from '../ui/Card';
import { input } from '../ui/classes';
import { Figure, Formula, InfoButton as InfoFor, Inputs } from '../ui/Info';
import { LuckMeter, LuckExplanation } from './LuckMeter';
import { PlayerBadge } from './PlayerTurn';

/** How the session went: luck, players, rolled vs expected, notable things and the luck curve. */
export function Evaluation({ wide }: { wide?: boolean }) {
  const { t } = useI18n();
  const app = useAppState();
  const scored = scoredRolls(app.rolls);
  if (scored.length === 0) {
    return (
      <p
        className="text-sm text-muted-foreground"
        data-testid="evaluation-empty"
      >
        {t('session.evaluationEmpty')}
      </p>
    );
  }
  const luck = (
    <Card title={t('luck.title')} headingLevel={3}>
      <LuckMeter luck={sessionLuck(scored)} />
    </Card>
  );
  // A wide screen's dashboard, in two columns: luck over what was rolled against what was expected; the players, the
  // luck curve and the notable things beside them.
  if (wide)
    return (
      <div
        className="grid items-start gap-5 lg:grid-cols-2"
        data-testid="evaluation"
      >
        <div className="min-w-0 space-y-5">
          {luck}
          <RolledVsExpected />
        </div>
        <div className="min-w-0 space-y-5">
          <Players />
          <LuckCurve />
          <Notable />
        </div>
      </div>
    );
  return (
    <div className="space-y-4" data-testid="evaluation">
      {luck}
      <Players />
      <RolledVsExpected />
      <Notable />
      <LuckCurve />
    </div>
  );
}

function Players() {
  const { t, locale } = useI18n();
  const app = useAppState();
  const lucks = playerLuck(app.rolls, app.players).filter(
    (entry) => entry.luck.rolls > 0,
  );
  if (lucks.length === 0) return null;
  const lucky = luckyOne(lucks);
  return (
    <Card title={t('players.luckTitle')} headingLevel={3} testId="player-luck">
      {lucky && (
        <div
          className="mb-4 rounded-lg border border-accent bg-accent/10 px-3 py-2.5"
          data-figure
          data-testid="lucky-one"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="font-bold">
              {t('players.luckyOne', {
                name: lucky.player.name,
                percent: formatPercent(lucky.luck.percentile, locale),
              })}
            </p>
            <InfoFor title={t('players.luckyOneTitle')}>
              <p>{t('explain.luckyOne')}</p>
              <Inputs
                rows={lucks.map(
                  (entry) =>
                    [
                      entry.player.name,
                      formatPercent(entry.luck.percentile, locale),
                    ] as const,
                )}
              />
            </InfoFor>
          </div>
        </div>
      )}
      <ul className="space-y-2">
        {lucks.map((entry) => (
          <li key={entry.player.id}>
            <Figure
              label={
                <PlayerBadge
                  colour={entry.player.colour}
                  name={entry.player.name}
                />
              }
              value={`${formatPercent(entry.luck.percentile, locale)} · ${formatSigned(entry.luck.averageDeviation, locale)}`}
              infoTitle={t('players.playerLuckTitle', {
                name: entry.player.name,
              })}
              info={<LuckExplanation luck={entry.luck} />}
            />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function RolledVsExpected() {
  const { t, locale, tCount } = useI18n();
  const app = useAppState();
  const groups = rollsByPool(app.rolls).filter((group) =>
    cachedSumDistribution(group.pool),
  );
  const [key, setKey] = useState<string>();
  const group = groups.find((g) => g.key === key) ?? groups[0];
  if (!group) return null;
  const distribution = cachedSumDistribution(group.pool);
  if (!distribution) return null;
  const totals = group.rolls.map((roll) => roll.total as number);
  // A bar per total for small pools; per range of totals for wide ones, the same ranges in chart and table.
  const list = binnedFrequencies(totals, distribution, binsFor(distribution));
  return (
    <Card title={t('session.histogram')} headingLevel={3} testId="histogram">
      {groups.length > 1 && (
        <label className="mb-3 block text-sm font-semibold">
          {t('session.histogramPool')}
          <select
            className={`${input} mt-1`}
            value={group.key}
            onChange={(event) => setKey(event.target.value)}
          >
            {groups.map((g) => (
              <option key={g.key} value={g.key}>
                {formatPool(g.pool)} ({g.rolls.length})
              </option>
            ))}
          </select>
        </label>
      )}
      <BarChart
        title={tCount('session.histogramChart', totals.length, {
          pool: formatPool(group.pool),
        })}
        description={t('session.histogramDescription')}
        bars={list.map((frequency) => ({
          label: formatBin(frequency.bin, locale),
          tick: formatBinTick(frequency.bin, locale),
          value: frequency.count,
          expected: frequency.expected,
        }))}
        valueName={t('session.rolled')}
        expectedName={t('session.expected')}
        formatValue={(value) => formatNumber(value, locale, 1)}
        testId="histogram-chart"
      />
    </Card>
  );
}

function Notable() {
  const { t, tCount, locale } = useI18n();
  const app = useAppState();
  const group = rollsByPool(app.rolls).find((g) =>
    cachedSumDistribution(g.pool),
  );
  if (!group) return null;
  const distribution = cachedSumDistribution(group.pool);
  if (!distribution) return null;
  const totals = group.rolls.map((roll) => roll.total as number);
  // Single totals only when they are likely enough to repeat (see PER_VALUE_MIN_PROBABILITY); else ranges of totals.
  const perValue = perValueMeaningful(distribution);
  const streak = perValue ? longestStreak(totals, distribution) : undefined;
  const extreme = perValue
    ? extremes(
        frequencies(totals, distribution).map((frequency) => ({
          ...frequency,
          bin: { from: frequency.value, to: frequency.value },
        })),
      )
    : extremes<BinFrequency>(
        binnedFrequencies(totals, distribution, binsFor(distribution)),
      );
  const drought = perValue
    ? droughts(totals, distribution).find((d) => d.probability >= 0.05)
    : undefined;
  const pool = formatPool(group.pool);
  return (
    <Card
      title={t('notable.title', { pool })}
      headingLevel={3}
      testId="notable"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {streak && streak.length > 1 && (
          <Figure
            label={t('notable.streak')}
            value={t('notable.streakValue', {
              length: streak.length,
              value: streak.value,
              n: formatNumber(oneIn(streak.probability), locale),
            })}
            infoTitle={t('notable.streak')}
            info={
              <>
                <p>{t('explain.streak')}</p>
                <Formula>{`P = P(X = ${streak.value})^${streak.length}`}</Formula>
                <Inputs
                  rows={[
                    [
                      `P(X = ${streak.value})`,
                      formatPercent(
                        streak.probability ** (1 / streak.length),
                        locale,
                      ),
                    ],
                    [t('explain.length'), String(streak.length)],
                    ['P', formatPercent(streak.probability, locale)],
                    [
                      t('explain.oneIn'),
                      `1 : ${formatNumber(oneIn(streak.probability), locale)}`,
                    ],
                  ]}
                />
              </>
            }
            testId="notable-streak"
          />
        )}
        {extreme &&
          (['most', 'least'] as const).map((kind) => (
            <Figure
              key={kind}
              label={t(perValue ? `notable.${kind}` : `notable.${kind}Range`)}
              value={t('notable.frequencyValue', {
                value: formatBin(extreme[kind].bin, locale),
                count: extreme[kind].count,
                expected: formatExpectedCount(extreme[kind].expected, locale),
              })}
              infoTitle={t(
                perValue ? `notable.${kind}` : `notable.${kind}Range`,
              )}
              info={
                <FrequencyInfo
                  bin={extreme[kind].bin}
                  count={extreme[kind].count}
                  expected={extreme[kind].expected}
                  rolls={totals.length}
                />
              }
              testId={`notable-${kind}`}
            />
          ))}
        {drought && (
          <Figure
            label={t('notable.drought')}
            value={tCount('notable.droughtValue', drought.missing, {
              value: drought.value,
              missing: drought.missing,
            })}
            infoTitle={t('notable.drought')}
            info={
              <>
                <p>{t('explain.drought')}</p>
                <Formula>{`(1 − p)^n = (1 − ${formatNumber(drought.probability, locale, 4)})^${drought.missing}`}</Formula>
                <Inputs
                  rows={[
                    ['p', formatPercent(drought.probability, locale)],
                    ['n', String(drought.missing)],
                    [
                      t('explain.result'),
                      formatPercent(drought.droughtProbability, locale),
                    ],
                  ]}
                />
              </>
            }
          />
        )}
        <Figure
          label={t('notable.mean')}
          value={`${formatNumber(totals.reduce((a, b) => a + b, 0) / totals.length, locale)} / ${formatNumber(summarize(distribution).mean, locale)}`}
          infoTitle={t('notable.mean')}
          info={
            <>
              <p>{t('explain.mean')}</p>
              <Formula>{'x̄ = Σxᵢ / n;  E[X] = Σ x·P(X = x)'}</Formula>
              <Inputs rows={[[t('explain.rolls'), String(totals.length)]]} />
            </>
          }
          testId="notable-mean"
        />
      </div>
      {!perValue && (
        <p
          className="mt-3 text-sm text-muted-foreground"
          data-testid="notable-per-range"
        >
          {t('notable.perRange', {
            percent: formatPercent(
              distribution.probabilities.reduce((a, b) => Math.max(a, b), 0),
              locale,
            ),
            threshold: formatPercent(PER_VALUE_MIN_PROBABILITY, locale),
          })}
        </p>
      )}
    </Card>
  );
}

/** The event a bin stands for, in formula form: X = 7, 1,300 ≤ X ≤ 1,349, X ≥ 1,850. */
function binEvent(bin: Bin, locale: string): string {
  const from = formatNumber(bin.from, locale);
  const to = formatNumber(bin.to, locale);
  if (bin.from === bin.to) return `X = ${from}`;
  if (bin.tail === 'low') return `X ≤ ${to}`;
  if (bin.tail === 'high') return `X ≥ ${from}`;
  return `${from} ≤ X ≤ ${to}`;
}

function FrequencyInfo({
  bin,
  count,
  expected,
  rolls,
}: {
  bin: Bin;
  count: number;
  expected: number;
  rolls: number;
}) {
  const { t, locale } = useI18n();
  return (
    <>
      <p>{t('explain.frequency')}</p>
      <Formula>{`E[count] = n · P(${binEvent(bin, locale)})`}</Formula>
      <Inputs
        rows={[
          ['n', String(rolls)],
          [t('session.rolled'), String(count)],
          [t('session.expected'), formatNumber(expected, locale, 2)],
        ]}
      />
    </>
  );
}

function LuckCurve() {
  const { t, locale } = useI18n();
  const app = useAppState();
  const { all, perPlayer } = curves(app.rolls, app.players);
  const series: Series[] = [
    {
      name: t('curve.all'),
      points: all.points.map((p) => ({
        x: p.sessionIndex,
        y: p.cumulativeDeviation,
        note: `${formatPool(p.roll.pool)} → ${p.roll.total ?? ''}`,
      })),
    },
    ...perPlayer
      .map((curve, index) => ({
        name: app.players[index].name,
        style: index + 1,
        points: curve.points.map((p) => ({
          x: p.sessionIndex,
          y: p.cumulativeDeviation,
          note: `${formatPool(p.roll.pool)} → ${p.roll.total ?? ''}`,
        })),
      }))
      .filter((s) => s.points.length > 0),
  ];
  const x = all.points.map((p) => p.sessionIndex);
  const bands: Band[] = [2, 1].map((k) => ({
    name: t(k === 1 ? 'curve.band1' : 'curve.band2'),
    x,
    lower: all.points.map((p) => -k * p.standardDeviation),
    upper: all.points.map((p) => k * p.standardDeviation),
    strength: k as 1 | 2,
  }));
  const last = all.points.at(-1);
  return (
    <Card
      title={t('curve.title')}
      headingLevel={3}
      testId="luck-curve"
      actions={
        last && (
          <InfoFor title={t('curve.title')}>
            <p>{t('explain.curve')}</p>
            <Formula>{'Dₖ = Σᵢ≤ₖ (xᵢ − E[Xᵢ]);  σₖ = √Σᵢ≤ₖ Var(Xᵢ)'}</Formula>
            <Inputs
              rows={[
                [t('explain.rolls'), String(last.index)],
                ['Dₙ', formatSigned(last.cumulativeDeviation, locale)],
                ['σₙ', formatNumber(last.standardDeviation, locale)],
              ]}
            />
          </InfoFor>
        )
      }
    >
      <LineChart
        title={t('curve.chart')}
        description={t('curve.description')}
        series={series}
        bands={bands}
        xName={t('curve.roll')}
        formatY={(value) => formatSigned(value, locale, 1)}
        zeroLine
        testId="luck-curve-chart"
      />
    </Card>
  );
}

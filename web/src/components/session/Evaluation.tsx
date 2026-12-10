'use client';

import { useState } from 'react';

import { BarChart } from '@/components/charts/BarChart';
import {
  LineChart,
  type Band,
  type Series,
} from '@/components/charts/LineChart';
import { summarize } from '@/engine/distribution';
import { sessionLuck } from '@/engine/luck';
import {
  droughts,
  extremes,
  frequencies,
  longestStreak,
} from '@/engine/notable';
import { formatPool } from '@/engine/notation';
import { oneIn } from '@/engine/odds';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatPercent, formatSigned } from '@/lib/format';
import { useAppState } from '@/state/AppState';
import { curves, luckyOne, playerLuck } from '@/state/evaluation';
import { cachedSumDistribution, rollsByPool, scoredRolls } from '@/state/rolls';

import { Card } from '../ui/Card';
import { input } from '../ui/classes';
import { Figure, Formula, InfoButton as InfoFor, Inputs } from '../ui/Info';
import { LuckMeter, LuckExplanation } from './LuckMeter';
import { PlayerBadge } from './PlayerTurn';

/** How the session went: luck, players, rolled vs expected, notable things and the luck curve. */
export function Evaluation() {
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
  return (
    <div className="space-y-4" data-testid="evaluation">
      <Card title={t('luck.title')} headingLevel={3}>
        <LuckMeter luck={sessionLuck(scored)} />
      </Card>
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
  const { t, locale } = useI18n();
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
  const list = frequencies(totals, distribution);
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
        title={t('session.histogramChart', {
          pool: formatPool(group.pool),
          rolls: totals.length,
        })}
        description={t('session.histogramDescription')}
        bars={list.map((frequency) => ({
          label: String(frequency.value),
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
  const { t, locale } = useI18n();
  const app = useAppState();
  const group = rollsByPool(app.rolls).find((g) =>
    cachedSumDistribution(g.pool),
  );
  if (!group) return null;
  const distribution = cachedSumDistribution(group.pool);
  if (!distribution) return null;
  const totals = group.rolls.map((roll) => roll.total as number);
  const streak = longestStreak(totals, distribution);
  const extreme = extremes(frequencies(totals, distribution));
  const drought = droughts(totals, distribution).find(
    (d) => d.probability >= 0.05,
  );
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
        {extreme && (
          <>
            <Figure
              label={t('notable.most')}
              value={t('notable.frequencyValue', {
                value: extreme.most.value,
                count: extreme.most.count,
                expected: formatNumber(extreme.most.expected, locale, 1),
              })}
              infoTitle={t('notable.most')}
              info={
                <FrequencyInfo
                  value={extreme.most.value}
                  count={extreme.most.count}
                  expected={extreme.most.expected}
                  rolls={totals.length}
                />
              }
            />
            <Figure
              label={t('notable.least')}
              value={t('notable.frequencyValue', {
                value: extreme.least.value,
                count: extreme.least.count,
                expected: formatNumber(extreme.least.expected, locale, 1),
              })}
              infoTitle={t('notable.least')}
              info={
                <FrequencyInfo
                  value={extreme.least.value}
                  count={extreme.least.count}
                  expected={extreme.least.expected}
                  rolls={totals.length}
                />
              }
            />
          </>
        )}
        {drought && (
          <Figure
            label={t('notable.drought')}
            value={t('notable.droughtValue', {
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
        />
      </div>
    </Card>
  );
}

function FrequencyInfo({
  value,
  count,
  expected,
  rolls,
}: {
  value: number;
  count: number;
  expected: number;
  rolls: number;
}) {
  const { t, locale } = useI18n();
  return (
    <>
      <p>{t('explain.frequency')}</p>
      <Formula>{`E[count] = n · P(X = ${value})`}</Formula>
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

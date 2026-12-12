'use client';

import Link from 'next/link';
import { useState } from 'react';

import { BarChart } from '@/components/charts/BarChart';
import { LuckExplanation, LuckMeter } from '@/components/session/LuckMeter';
import { FeatureGate } from '@/components/settings/Features';
import { Card } from '@/components/ui/Card';
import { input } from '@/components/ui/classes';
import { Figure, Formula, Inputs } from '@/components/ui/Info';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatPercent, formatSigned } from '@/lib/format';
import { useAppState } from '@/state/AppState';
import {
  allTime,
  luckByDie,
  luckByPlayerName,
  playRolls,
  rollsPerMonth,
  sessionExtremes,
  years,
  MIN_SESSION_ROLLS,
} from '@/state/longTerm';
import { useAllRolls } from '@/state/useAllRolls';

export default function StatsPage() {
  return (
    <FeatureGate feature="stats">
      <Stats />
    </FeatureGate>
  );
}

function Stats() {
  const { t, locale } = useI18n();
  const app = useAppState();
  const { rolls, players, loaded } = useAllRolls();
  const play = playRolls(rolls, app.sessions);
  const figures = allTime(rolls, app.sessions);
  const yearList = years(play);
  const [chosenYear, setChosenYear] = useState<number>();
  const year = chosenYear ?? yearList[0] ?? new Date().getFullYear();
  const months = rollsPerMonth(play, year);
  const extremes = sessionExtremes(play, app.sessions, year);
  const monthName = new Intl.DateTimeFormat(locale, { month: 'short' });

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t('stats.title')}</h1>
      {loaded && figures.rolls === 0 && (
        <p className="text-muted-foreground" data-testid="stats-empty">
          {t('stats.empty')}
        </p>
      )}
      <Card title={t('stats.allTime')} testId="stats-all-time">
        <div className="mb-4 grid grid-cols-2 gap-3">
          <Figure
            label={t('stats.sessions')}
            value={formatNumber(figures.sessions, locale)}
            infoTitle={t('stats.sessions')}
            info={<p>{t('explain.statsSessions')}</p>}
          />
          <Figure
            label={t('stats.rolls')}
            value={formatNumber(figures.rolls, locale)}
            infoTitle={t('stats.rolls')}
            info={<p>{t('explain.statsRolls')}</p>}
            testId="stats-rolls"
          />
        </div>
        <LuckMeter luck={figures.luck} testId="stats-luck" />
        {figures.rarest && (
          <div className="mt-4">
            <Figure
              label={t('stats.rarest')}
              value={`${figures.rarest.notation} → ${figures.rarest.roll.total ?? ''} (${formatPercent(figures.rarest.probability, locale)})`}
              infoTitle={t('stats.rarest')}
              info={
                <>
                  <p>{t('explain.rarest')}</p>
                  <Formula>
                    {'min over rolls of min(P(X ≥ x), P(X ≤ x))'}
                  </Formula>
                  <Inputs
                    rows={[
                      [
                        t('explain.result'),
                        formatPercent(figures.rarest.probability, locale),
                      ],
                    ]}
                  />
                </>
              }
            />
            {app.settings.features.trophies && (
              <Link
                href={`/trophies/#roll-${figures.rarest.roll.id}`}
                className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-accent underline"
                data-testid="stats-trophies-link"
              >
                {t('trophies.allMoments')}
              </Link>
            )}
          </div>
        )}
      </Card>

      <PerList
        title={t('stats.perPlayer')}
        entries={luckByPlayerName(play, players).map((entry) => ({
          key: entry.name,
          name: entry.name,
          luck: entry.luck,
        }))}
      />
      <PerList
        title={t('stats.perDie')}
        entries={luckByDie(play, app.namedDice).map((entry) => ({
          key: entry.die.id,
          name: entry.die.name,
          luck: entry.luck,
        }))}
      />

      <Card
        title={t('stats.year')}
        testId="stats-year"
        actions={
          yearList.length > 1 && (
            <label className="text-sm font-semibold">
              <span className="sr-only">{t('stats.chooseYear')}</span>
              <select
                className={input}
                value={year}
                onChange={(event) => setChosenYear(Number(event.target.value))}
              >
                {yearList.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
          )
        }
      >
        <BarChart
          // A year is a name, not a quantity: 2026, never "2,026".
          title={t('stats.perMonth', { year: String(year) })}
          description={t('stats.perMonthDescription')}
          bars={months.map((count, month) => ({
            label: monthName.format(new Date(year, month, 1)),
            value: count,
          }))}
          valueName={t('stats.rolls')}
          formatValue={(value) => formatNumber(value, locale, 0)}
          testId="stats-months"
        />
        {extremes ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {(['luckiest', 'unluckiest'] as const).map((kind) => (
              <Figure
                key={kind}
                label={t(`stats.${kind}`)}
                value={`${extremes[kind].session.name} · ${formatPercent(extremes[kind].luck.percentile, locale)}`}
                infoTitle={t(`stats.${kind}`)}
                info={
                  <>
                    <p>
                      {t('explain.sessionRanking', { min: MIN_SESSION_ROLLS })}
                    </p>
                    <LuckExplanation luck={extremes[kind].luck} />
                  </>
                }
              />
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            {t('stats.noRanking', { min: MIN_SESSION_ROLLS })}
          </p>
        )}
      </Card>
    </div>
  );
}

function PerList({
  title,
  entries,
}: {
  title: string;
  entries: {
    key: string;
    name: string;
    luck: import('@/engine/luck').SessionLuck;
  }[];
}) {
  const { t, locale, tCount } = useI18n();
  if (entries.length === 0) return null;
  return (
    <Card title={title}>
      <ul className="space-y-2">
        {entries.map((entry) => (
          <li key={entry.key}>
            <Figure
              label={entry.name}
              value={`${formatPercent(entry.luck.percentile, locale)} · ${formatSigned(entry.luck.averageDeviation, locale)} · ${tCount('stats.rollCount', entry.luck.rolls)}`}
              infoTitle={t('players.playerLuckTitle', { name: entry.name })}
              info={<LuckExplanation luck={entry.luck} />}
            />
          </li>
        ))}
      </ul>
    </Card>
  );
}

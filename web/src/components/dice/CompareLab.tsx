'use client';

import { useMemo, useState } from 'react';

import { DataTable } from '@/components/charts/ChartFrame';
import { niceTicks } from '@/components/charts/scale';
import {
  luckInterval,
  rankWithUncertainty,
  type Interval,
  type Ranking,
} from '@/engine/compare';
import { LAB_ALPHA, sequentialTest } from '@/engine/sequential';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatPercent, formatWholePercent } from '@/lib/format';
import { useAppState } from '@/state/AppState';
import { namedDie } from '@/state/collection';
import { labEntries } from '@/state/fairness';
import { useAllRolls } from '@/state/useAllRolls';
import type { NamedDieRecord } from '@/storage/schema';

import { Card } from '../ui/Card';
import { Formula, Inputs } from '../ui/Info';
import { LabFrame } from './LabFrame';

interface Row {
  readonly record: NamedDieRecord;
  readonly rolls: number;
  readonly verdict: ReturnType<typeof sequentialTest>['verdict'];
  readonly fairness: Interval;
  readonly luck?: Interval;
}

/** Which of my dice is the fairest, which the luckiest – with intervals, and a leader named only when it is clear. */
export function CompareLab() {
  const { t, locale } = useI18n();
  const app = useAppState();
  const { rolls } = useAllRolls();
  const tested = useMemo(
    () =>
      app.namedDice
        .map((record) => ({
          record,
          sequence: labEntries(namedDie(record), rolls, app.sessions).map(
            (entry) => entry.faceIndex,
          ),
        }))
        .filter(
          (die) => die.sequence.length > 0 && die.record.faces.length >= 2,
        ),
    [app.namedDice, app.sessions, rolls],
  );
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
  const chosen = tested.filter((die) => !excluded.has(die.record.id));
  // Every interval is widened for comparing several dice at once (Bonferroni), so all hold together with 95 %.
  const alpha = LAB_ALPHA / Math.max(1, chosen.length);
  const rows: Row[] = useMemo(
    () =>
      tested
        .filter((die) => !excluded.has(die.record.id))
        .map(({ record, sequence }) => {
          const report = sequentialTest(sequence, record.faces.length, {
            alpha,
          });
          const luck = luckInterval(record.faces, sequence, alpha);
          return {
            record,
            rolls: sequence.length,
            verdict: report.verdict,
            fairness: {
              estimate: report.deviation.estimate,
              lower: report.deviation.lower,
              upper: report.deviation.upper,
            },
            ...(luck ? { luck } : {}),
          };
        }),
    [tested, excluded, alpha],
  );
  const fairest = rankWithUncertainty(
    rows.map((row) => ({ item: row, interval: row.fairness })),
    'lower',
  );
  const luckiest = rankWithUncertainty(
    rows.flatMap((row) =>
      row.luck ? [{ item: row, interval: row.luck }] : [],
    ),
    'higher',
  );

  return (
    <div className="space-y-4" data-testid="lab-compare">
      <Card title={t('compare.title')} headingLevel={3} testId="bench-compare">
        <p className="text-sm text-muted-foreground">{t('compare.help')}</p>
        {tested.length === 0 ? (
          <p className="mt-3 text-sm" data-testid="compare-empty">
            {t('compare.empty')}
          </p>
        ) : (
          <fieldset className="mt-3">
            <legend className="text-sm font-semibold">
              {t('compare.pick')}
            </legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {tested.map(({ record, sequence }) => {
                const on = !excluded.has(record.id);
                return (
                  <label
                    key={record.id}
                    className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-control-border bg-card px-3 text-sm font-semibold [overflow-wrap:anywhere] transition-colors has-[:checked]:border-foreground has-[:checked]:bg-foreground has-[:checked]:text-background has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent"
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={on}
                      onChange={() =>
                        setExcluded((set) => {
                          const next = new Set(set);
                          if (on) next.add(record.id);
                          else next.delete(record.id);
                          return next;
                        })
                      }
                      data-testid={`compare-pick-${record.name}`}
                    />
                    <span
                      className="inline-block h-3.5 w-3.5 rounded-full border border-control-border"
                      style={{ background: record.colour }}
                      aria-hidden="true"
                    />
                    {record.name}
                    <span className="font-normal opacity-70 tabular">
                      {formatNumber(sequence.length, locale)}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
      </Card>

      {rows.length >= 2 && (
        <>
          <RankingCard
            title={t('compare.fairest.title')}
            ranking={fairest}
            kind="fairest"
            alpha={alpha}
            format={(value) => formatPercent(Math.max(0, value), locale)}
            axis={(value) => formatWholePercent(Math.max(0, value), locale)}
          />
          {luckiest.ranked.length >= 2 && (
            <RankingCard
              title={t('compare.luckiest.title')}
              ranking={luckiest}
              kind="luckiest"
              alpha={alpha}
              format={(value) =>
                `${value >= 0 ? '+' : '−'}${formatNumber(Math.abs(value), locale, 2)} σ`
              }
              axis={(value) =>
                `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatNumber(Math.abs(value), locale, 1)} σ`
              }
            />
          )}
        </>
      )}
      {rows.length === 1 && (
        <p className="text-sm text-muted-foreground">{t('compare.pickTwo')}</p>
      )}
    </div>
  );
}

function RankingCard({
  title,
  ranking,
  kind,
  alpha,
  format,
  axis,
}: {
  title: string;
  ranking: Ranking<Row>;
  kind: 'fairest' | 'luckiest';
  alpha: number;
  /** Values in the sentence, table and info. */
  format: (value: number) => string;
  /** The shorter tick labels on the chart's axis. */
  axis: (value: number) => string;
}) {
  const { t, locale } = useI18n();
  const leader = ranking.ranked[0];
  const rivals = ranking.ranked.filter((r) => r.place > 1 && r.contender);
  const sentence = ranking.clear
    ? t(`compare.${kind}.clear`, { name: leader.item.record.name })
    : t(`compare.${kind}.unclear`, {
        name: leader.item.record.name,
        others: new Intl.ListFormat(locale, { type: 'disjunction' }).format(
          rivals.map((r) => r.item.record.name),
        ),
      });
  const values = ranking.ranked.flatMap((r) => [
    r.interval.lower,
    r.interval.upper,
  ]);
  const low = kind === 'fairest' ? 0 : Math.min(-0.5, ...values);
  const high =
    kind === 'fairest'
      ? Math.min(3, Math.max(0.5, ...values))
      : Math.max(0.5, ...values);
  const WIDTH = 400;
  const ROW = 40;
  const LEFT = 118;
  const RIGHT = 16;
  const height = ranking.ranked.length * ROW + 34;
  const x = (value: number) =>
    LEFT +
    ((Math.min(high, Math.max(low, value)) - low) / (high - low)) *
      (WIDTH - LEFT - RIGHT);
  const ticks = niceTicks(low, high, 4);

  return (
    <Card title={title} headingLevel={3} testId={`compare-${kind}`}>
      <p
        className="mb-3 text-base font-semibold"
        data-testid={`compare-${kind}-verdict`}
      >
        {sentence}
      </p>
      <LabFrame
        title={t(`compare.${kind}.chart`)}
        description={t(`compare.${kind}.description`)}
        testId={`compare-${kind}-chart`}
        info={
          <>
            <p>{t(`compare.${kind}.info`)}</p>
            <p>
              {t('compare.bonferroni', {
                count: ranking.ranked.length,
                alpha: formatPercent(alpha, locale),
              })}
            </p>
            <Formula>
              {kind === 'fairest'
                ? 'dev = maxᵢ |pᵢ − 1/k| / (1/k), from the simultaneous confidence sequences'
                : 'luck = mean of (face − μ)/σ;  ±√(2(V+ρ)·ln(√((V+ρ)/ρ)/α)) / n'}
            </Formula>
            <Inputs
              rows={ranking.ranked.map(
                (r) =>
                  [
                    r.item.record.name,
                    `${format(r.interval.estimate)} (${format(r.interval.lower)} … ${format(r.interval.upper)})`,
                  ] as const,
              )}
            />
          </>
        }
        table={
          <DataTable
            caption={title}
            columns={[
              t('compare.place'),
              t('bench.die'),
              'n',
              t('compare.estimate'),
              t('compare.interval'),
              t('compare.contender'),
            ]}
            rows={ranking.ranked.map((r) => [
              String(r.place),
              r.item.record.name,
              formatNumber(r.item.rolls, locale),
              format(r.interval.estimate),
              `${format(r.interval.lower)} … ${format(r.interval.upper)}`,
              r.contender ? '✓' : '',
            ])}
          />
        }
      >
        <svg
          viewBox={`0 0 ${WIDTH} ${height}`}
          className="h-auto w-full"
          aria-hidden="true"
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={x(tick)}
                x2={x(tick)}
                y1={0}
                y2={height - 26}
                stroke="var(--border)"
              />
              <text
                x={x(tick)}
                y={height - 8}
                textAnchor="middle"
                fontSize="13"
                fill="var(--muted-foreground)"
              >
                {axis(tick)}
              </text>
            </g>
          ))}
          {kind === 'luckiest' && (
            <line
              x1={x(0)}
              x2={x(0)}
              y1={0}
              y2={height - 26}
              stroke="var(--chart-expected)"
              strokeDasharray="4 3"
            />
          )}
          {ranking.ranked.map((r, index) => {
            const y = index * ROW + ROW / 2;
            return (
              <g key={r.item.record.id} opacity={r.contender ? 1 : 0.55}>
                <circle
                  cx={9}
                  cy={y}
                  r={8}
                  fill={r.item.record.colour}
                  stroke="var(--control-border)"
                />
                <text
                  x={24}
                  y={y}
                  dy="0.35em"
                  fontSize="14"
                  fontWeight="600"
                  fill="var(--foreground)"
                >
                  {r.item.record.name.slice(0, 11)}
                </text>
                <line
                  x1={x(r.interval.lower)}
                  x2={x(r.interval.upper)}
                  y1={y}
                  y2={y}
                  stroke={index === 0 ? 'var(--accent)' : 'var(--chart-bar)'}
                  strokeWidth="8"
                  strokeLinecap="round"
                />
                <circle
                  cx={x(r.interval.estimate)}
                  cy={y}
                  r="6"
                  fill="var(--foreground)"
                  stroke="var(--card)"
                  strokeWidth="2"
                />
              </g>
            );
          })}
        </svg>
      </LabFrame>
      <ul className="mt-3 space-y-1 text-sm">
        {ranking.ranked.map((r) => (
          <li
            key={r.item.record.id}
            className="flex justify-between gap-2 border-t border-border pt-1 tabular"
          >
            <span>
              {r.place}. {r.item.record.name}
            </span>
            <span className="text-muted-foreground">
              {t(`lab.short.${r.item.verdict}`)}
              {' · '}n = {formatNumber(r.item.rolls, locale)}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

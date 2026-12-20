'use client';

import { useId, useMemo, useState } from 'react';

import { DataTable } from '@/components/charts/ChartFrame';
import { LineChart } from '@/components/charts/LineChart';
import { niceTicks } from '@/components/charts/scale';
import type { Face } from '@/engine/dice';
import {
  driftSeries,
  driftWindow,
  earlyVersusLate,
  runningShares,
} from '@/engine/drift';
import { fairFunnel, type SequentialReport } from '@/engine/sequential';
import { useI18n } from '@/i18n/useI18n';
import {
  formatNumber,
  formatPValue,
  formatPercent,
  formatWholePercent,
} from '@/lib/format';

import { Figure, Formula, InfoButton, Inputs } from '../ui/Info';
import { input, label } from '../ui/classes';
import { LabFrame, biasFill } from './LabFrame';
import { OrderOfRolls } from './OrderOfRolls';

const WIDTH = 400;
const HEIGHT = 240;
const MARGIN = { top: 10, right: 10, bottom: 26, left: 40 };

/** At most `limit` evenly spread points of a series, always with its last. */
function thin<T>(
  values: readonly T[],
  limit: number,
): { index: number; value: T }[] {
  const step = Math.max(1, Math.ceil(values.length / limit));
  return values.flatMap((value, index) =>
    index % step === 0 || index === values.length - 1 ? [{ index, value }] : [],
  );
}

/** A chart from the shared library with the info button every figure has. */
function WithInfo({
  title,
  info,
  children,
}: {
  title: string;
  info: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="relative [&_figcaption]:pr-12" data-figure>
      <div className="absolute top-0 right-0">
        <InfoButton title={title}>{info}</InfoButton>
      </div>
      {children}
    </div>
  );
}

/**
 * How the die behaved over time: the funnel of running shares, the evidence trail, drift between windows, and whether
 * a roll depends on the one before.
 */
export function OverTime({
  faces,
  sequence,
  report,
}: {
  faces: readonly Face[];
  sequence: readonly number[];
  report: SequentialReport;
}) {
  const { t, locale } = useI18n();
  const evidence = thin(report.history, 300);
  const threshold = Math.log10(1 / report.alpha);
  const window = driftWindow(faces.length, sequence.length);
  const drift = useMemo(
    () => driftSeries(sequence, faces.length, window),
    [sequence, faces.length, window],
  );
  const outside = drift.filter((point) => Math.abs(point.z) > 2).length;
  const split = earlyVersusLate(sequence, faces.length);

  return (
    <div className="space-y-6">
      <Funnel faces={faces} sequence={sequence} report={report} />

      <WithInfo
        title={t('lab.trail.title')}
        info={
          <>
            <p>{t('lab.trail.info')}</p>
            <Formula>
              {'E = (1/k) Σᵢ Mᵢ(1/k);  P(ever E ≥ 1/α | fair) ≤ α'}
            </Formula>
            <Inputs
              rows={[
                ['n', formatNumber(report.rolls, locale)],
                ['1/α', formatNumber(1 / report.alpha, locale)],
                [
                  t('lab.peak'),
                  formatNumber(Math.exp(report.peakLogEvidence), locale, 1),
                ],
              ]}
            />
          </>
        }
      >
        {report.rolls === 0 ? (
          <p className="text-sm text-muted-foreground">{t('chart.empty')}</p>
        ) : (
          <LineChart
            title={t('lab.trail.title')}
            description={t('lab.trail.description')}
            xName={t('lab.roll')}
            series={[
              {
                name: t('lab.trail.evidence'),
                points: evidence.map(({ index, value }) => ({
                  x: index + 1,
                  y: value / Math.LN10,
                })),
              },
              {
                name: t('lab.trail.threshold', {
                  odds: formatNumber(1 / report.alpha, locale),
                }),
                points: [
                  { x: 1, y: threshold },
                  { x: report.rolls, y: threshold },
                ],
                style: 1,
              },
            ]}
            formatY={(y) => formatNumber(10 ** y, locale, y < 0 ? 2 : 0)}
            showMarkers={false}
            testId="lab-trail"
          />
        )}
      </WithInfo>

      <WithInfo
        title={t('lab.drift.title')}
        info={
          <>
            <p>{t('lab.drift.info')}</p>
            <Formula>{'z = (χ²_window − (k − 1)) / √(2(k − 1))'}</Formula>
            <Inputs
              rows={[
                [t('lab.drift.window'), formatNumber(window, locale)],
                [t('lab.drift.points'), formatNumber(drift.length, locale)],
                [t('lab.drift.outside'), formatNumber(outside, locale)],
              ]}
            />
          </>
        }
      >
        {drift.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t('lab.drift.notYet', { window })}
          </p>
        ) : (
          <>
            <LineChart
              title={t('lab.drift.title')}
              description={t('lab.drift.description', { window })}
              xName={t('lab.roll')}
              series={[
                {
                  name: t('lab.drift.series', { window }),
                  points: drift.map((point) => ({ x: point.end, y: point.z })),
                },
              ]}
              bands={[
                {
                  name: t('lab.drift.band2'),
                  x: drift.map((point) => point.end),
                  lower: drift.map(() => -2),
                  upper: drift.map(() => 2),
                  strength: 2,
                },
                {
                  name: t('lab.drift.band1'),
                  x: drift.map((point) => point.end),
                  lower: drift.map(() => -1),
                  upper: drift.map(() => 1),
                  strength: 1,
                },
              ]}
              formatY={(y) => formatNumber(y, locale, 1)}
              zeroLine
              testId="lab-drift"
            />
            <p
              className="text-sm text-muted-foreground"
              data-testid="lab-drift-summary"
            >
              {t('lab.drift.summary', { outside, total: drift.length })}
            </p>
          </>
        )}
      </WithInfo>

      {split && (
        <Figure
          label={t('lab.split.label')}
          value={`p = ${formatPValue(split.pValue, locale, 3)}`}
          infoTitle={t('lab.split.label')}
          testId="lab-split"
          info={
            <>
              <p>{t('lab.split.info')}</p>
              <Formula>
                {'χ² = Σ (O − E)² / E  over the 2 × k table;  df = k − 1'}
              </Formula>
              <Inputs
                rows={[
                  [t('lab.split.early'), split.early.join(' · ')],
                  [t('lab.split.late'), split.late.join(' · ')],
                  ['χ²', formatNumber(split.statistic, locale, 2)],
                  [t('bench.df'), String(split.degreesOfFreedom)],
                  ['p', formatPValue(split.pValue, locale, 4)],
                ]}
              />
            </>
          }
        />
      )}

      <OrderOfRolls faces={faces} sequence={sequence} />
    </div>
  );
}

function Funnel({
  faces,
  sequence,
  report,
}: {
  faces: readonly Face[];
  sequence: readonly number[];
  report: SequentialReport;
}) {
  const { t, locale } = useI18n();
  const selectId = useId();
  const mostOff = report.faceReports.reduce(
    (best, face, index) =>
      Math.abs(face.relative) > Math.abs(report.faceReports[best].relative)
        ? index
        : best,
    0,
  );
  const [chosen, setChosen] = useState<number>();
  const highlighted = chosen ?? mostOff;
  const { rolls, shares } = useMemo(
    () => runningShares(sequence, faces.length, 120),
    [sequence, faces.length],
  );
  const funnel = useMemo(
    () => rolls.map((n) => fairFunnel(n, faces.length, report.alpha)),
    [rolls, faces.length, report.alpha],
  );
  const p = 1 / faces.length;
  // The first rolls swing wildly; the scale follows the rolls after the first few rounds.
  const settled = rolls.findIndex((n) => n >= 4 * faces.length);
  const later =
    settled < 0 ? [] : shares.flatMap((line) => line.slice(settled));
  const yMax = Math.min(1, Math.max(2.4 * p, ...later.map((s) => s * 1.1)));
  const xMax = Math.max(2, rolls.at(-1) ?? 2);
  const x = (n: number) =>
    MARGIN.left + ((n - 1) / (xMax - 1)) * (WIDTH - MARGIN.left - MARGIN.right);
  const y = (share: number) =>
    HEIGHT -
    MARGIN.bottom -
    (Math.min(share, yMax) / yMax) * (HEIGHT - MARGIN.top - MARGIN.bottom);
  const line = (values: readonly number[]) =>
    values
      .map(
        (v, i) =>
          `${i ? 'L' : 'M'}${x(rolls[i]).toFixed(1)} ${y(v).toFixed(1)}`,
      )
      .join('');
  const band =
    funnel.length > 0
      ? `${funnel.map((f, i) => `${i ? 'L' : 'M'}${x(rolls[i]).toFixed(1)} ${y(f.upper).toFixed(1)}`).join('')}${[
          ...funnel,
        ]
          .map((f, i) => [f, i] as const)
          .reverse()
          .map(
            ([f, i]) => `L${x(rolls[i]).toFixed(1)} ${y(f.lower).toFixed(1)}`,
          )
          .join('')}Z`
      : '';
  const yTicks = niceTicks(0, yMax, 4);
  const xTicks = niceTicks(1, xMax, 5).filter((tick) => Number.isInteger(tick));
  const face = report.faceReports[highlighted];
  const highlightColour =
    face?.flag !== undefined ? biasFill(face.relative, 1) : 'var(--accent)';

  const table = (
    <DataTable
      caption={t('lab.funnel.title')}
      columns={[
        t('lab.roll'),
        t('lab.funnel.shareOf', { face: String(faces[highlighted]) }),
        t('lab.funnel.lower'),
        t('lab.funnel.upper'),
      ]}
      rows={rolls.map((n, i) => [
        formatNumber(n, locale),
        formatPercent(shares[highlighted][i], locale),
        formatPercent(funnel[i].lower, locale),
        formatPercent(funnel[i].upper, locale),
      ])}
    />
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={selectId} className={label}>
            {t('lab.funnel.highlight')}
          </label>
          <select
            id={selectId}
            className={`${input} mt-1 w-auto min-w-24`}
            value={highlighted}
            onChange={(event) => setChosen(Number(event.target.value))}
            data-testid="lab-funnel-face"
          >
            {faces.map((f, index) => (
              <option key={index} value={index}>
                {String(f)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <LabFrame
        title={t('lab.funnel.title')}
        description={t('lab.funnel.description')}
        testId="lab-funnel"
        table={table}
        legend={
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <li className="flex items-center gap-1.5">
              <span
                className="inline-block h-3 w-4 rounded-sm"
                style={{ background: 'var(--chart-band-1)' }}
                aria-hidden="true"
              />
              {t('lab.funnel.band')}
            </li>
            <li className="flex items-center gap-1.5">
              <span
                className="inline-block h-0.5 w-4"
                style={{ background: highlightColour }}
                aria-hidden="true"
              />
              {t('lab.funnel.shareOf', { face: String(faces[highlighted]) })}
            </li>
            <li className="flex items-center gap-1.5">
              <span
                className="inline-block h-0.5 w-4"
                style={{ background: 'var(--chart-bar)' }}
                aria-hidden="true"
              />
              {t('lab.funnel.others')}
            </li>
          </ul>
        }
        info={
          <>
            <p>{t('lab.funnel.info')}</p>
            <Formula>{'funnel(n) = { x/n : Mᵢ(1/k) < k/α }'}</Formula>
            <Inputs
              rows={[
                ['n', formatNumber(report.rolls, locale)],
                ['1/k', formatPercent(p, locale)],
                ['α', formatPercent(report.alpha, locale)],
              ]}
            />
          </>
        }
      >
        {rolls.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {t('chart.empty')}
          </p>
        ) : (
          <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            className="h-auto w-full"
            aria-hidden="true"
          >
            <path d={band} fill="var(--chart-band-1)" />
            {yTicks.map((tick) => (
              <g key={tick}>
                <line
                  x1={MARGIN.left}
                  x2={WIDTH - MARGIN.right}
                  y1={y(tick)}
                  y2={y(tick)}
                  stroke="var(--border)"
                />
                <text
                  x={MARGIN.left - 6}
                  y={y(tick)}
                  dy="0.32em"
                  textAnchor="end"
                  fontSize="12"
                  fill="var(--muted-foreground)"
                >
                  {formatWholePercent(tick, locale)}
                </text>
              </g>
            ))}
            {xTicks.map((tick) => (
              <text
                key={tick}
                x={x(tick)}
                y={HEIGHT - 8}
                textAnchor="middle"
                fontSize="12"
                fill="var(--muted-foreground)"
              >
                {formatNumber(tick, locale)}
              </text>
            ))}
            <line
              x1={MARGIN.left}
              x2={WIDTH - MARGIN.right}
              y1={y(p)}
              y2={y(p)}
              stroke="var(--chart-expected)"
              strokeDasharray="4 3"
            />
            {shares.map((values, index) =>
              index === highlighted ? null : (
                <path
                  key={index}
                  d={line(values)}
                  fill="none"
                  stroke="var(--chart-bar)"
                  strokeOpacity="0.55"
                  strokeWidth="1.25"
                />
              ),
            )}
            <path
              d={line(shares[highlighted])}
              fill="none"
              stroke={highlightColour}
              strokeWidth="2.75"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </LabFrame>
    </div>
  );
}

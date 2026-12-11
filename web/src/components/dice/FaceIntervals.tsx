'use client';

import { useState } from 'react';

import { DataTable } from '@/components/charts/ChartFrame';
import { niceTicks } from '@/components/charts/scale';
import type { Face } from '@/engine/dice';
import { wilsonInterval } from '@/engine/drift';
import type { SequentialReport } from '@/engine/sequential';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatPercent } from '@/lib/format';

import { Segmented } from '../ui/Segmented';
import { Formula, Inputs } from '../ui/Info';
import {
  BiasLegend,
  LabFrame,
  biasFill,
  formatRelative,
  wholePercent,
} from './LabFrame';

const WIDTH = 400;
const ROW = 30;
const LEFT = 36;
const RIGHT = 52;
const TOP = 8;
const AXIS = 26;

type Kind = 'anytime' | 'wilson';

/** Each face's share with its interval against the fair chance and the tolerance band: a forest plot of the die. */
export function FaceIntervals({
  faces,
  report,
}: {
  faces: readonly Face[];
  report: SequentialReport;
}) {
  const { t, locale } = useI18n();
  const [kind, setKind] = useState<Kind>('anytime');
  const [active, setActive] = useState<number>();
  const p = 1 / faces.length;
  const rows = report.faceReports.map((face, index) => {
    const interval =
      kind === 'anytime'
        ? { lower: face.lower, upper: face.upper }
        : wilsonInterval(face.count, report.rolls);
    return { ...face, ...interval, label: String(faces[index]) };
  });
  const height = TOP + rows.length * ROW + AXIS;
  const xMax = Math.min(
    1,
    Math.max(
      p * (1 + report.tolerance) * 1.25,
      ...rows.map((r) => r.share * 1.3),
      2.2 * p,
    ),
  );
  const x = (value: number) =>
    LEFT + (Math.min(value, xMax) / xMax) * (WIDTH - LEFT - RIGHT);
  const ticks = niceTicks(0, xMax, 4).filter((tick) => tick <= xMax);
  const shown = active === undefined ? undefined : rows[active];

  const table = (
    <DataTable
      caption={t('lab.intervals.title')}
      columns={[
        t('lab.face'),
        t('session.rolled'),
        t('lab.share'),
        t(`lab.intervals.kind.${kind}`),
        t('lab.relative'),
      ]}
      rows={rows.map((row) => [
        row.label,
        formatNumber(row.count, locale),
        formatPercent(row.share, locale),
        `${formatPercent(row.lower, locale)} – ${formatPercent(row.upper, locale)}`,
        formatRelative(row.relative, locale),
      ])}
    />
  );

  return (
    <div className="space-y-3">
      <Segmented
        label={t('lab.intervals.kindLabel')}
        options={(['anytime', 'wilson'] as const).map((value) => ({
          value,
          label: t(`lab.intervals.kind.${value}`),
        }))}
        value={kind}
        onChange={setKind}
        testId="lab-interval-kind"
      />
      <LabFrame
        title={t('lab.intervals.title')}
        description={t('lab.intervals.description')}
        testId="lab-intervals"
        table={table}
        legend={
          <div className="space-y-1">
            <BiasLegend />
            <p className="text-xs text-muted-foreground">
              {t('lab.intervals.legend', {
                tolerance: wholePercent(report.tolerance, locale),
              })}
            </p>
          </div>
        }
        info={
          <>
            <p>{t('lab.intervals.info')}</p>
            <p>{t(`lab.intervals.infoKind.${kind}`)}</p>
            <Formula>
              {kind === 'anytime'
                ? 'Cᵢ = { p : B(a+xᵢ, b+n−xᵢ)/B(a,b) / (pˣⁱ(1−p)ⁿ⁻ˣⁱ) < k/α }'
                : 'p̂ ± z·√(p̂(1−p̂)/n + z²/4n²), recentred: (p̂ + z²/2n)/(1 + z²/n)'}
            </Formula>
            <Inputs
              rows={[
                ['n', formatNumber(report.rolls, locale)],
                ['k', String(faces.length)],
                ['1/k', formatPercent(p, locale)],
                ['α', formatPercent(report.alpha, locale)],
              ]}
            />
          </>
        }
      >
        <svg
          viewBox={`0 0 ${WIDTH} ${height}`}
          className="h-auto w-full touch-pan-y select-none"
          aria-hidden="true"
          onPointerLeave={(event) =>
            event.pointerType === 'mouse' && setActive(undefined)
          }
        >
          <rect
            x={x(p * (1 - report.tolerance))}
            y={TOP - 4}
            width={
              x(p * (1 + report.tolerance)) - x(p * (1 - report.tolerance))
            }
            height={rows.length * ROW + 4}
            fill="var(--chart-band-2)"
            rx="4"
          />
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={x(tick)}
                x2={x(tick)}
                y1={TOP - 4}
                y2={TOP + rows.length * ROW}
                stroke="var(--border)"
              />
              <text
                x={x(tick)}
                y={height - 8}
                textAnchor="middle"
                fontSize="13"
                fill="var(--muted-foreground)"
              >
                {wholePercent(tick, locale)}
              </text>
            </g>
          ))}
          <line
            x1={x(p)}
            x2={x(p)}
            y1={TOP - 6}
            y2={TOP + rows.length * ROW + 2}
            stroke="var(--chart-expected)"
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />
          {rows.map((row, index) => {
            const y = TOP + index * ROW + ROW / 2;
            const clipped = row.upper > xMax;
            const colour = row.flag
              ? biasFill(row.relative, 1)
              : 'var(--chart-bar)';
            return (
              <g
                key={index}
                onPointerEnter={() => setActive(index)}
                onPointerDown={() => setActive(index)}
                opacity={active === undefined || active === index ? 1 : 0.5}
                className="transition-opacity"
              >
                <rect
                  x={0}
                  y={y - ROW / 2}
                  width={WIDTH}
                  height={ROW}
                  fill="transparent"
                />
                <text
                  x={LEFT - 10}
                  y={y}
                  dy="0.35em"
                  textAnchor="end"
                  fontSize="15"
                  fontWeight="600"
                  fill="var(--foreground)"
                >
                  {row.label}
                </text>
                {report.rolls > 0 && (
                  <>
                    <line
                      x1={x(row.lower)}
                      x2={x(row.upper)}
                      y1={y}
                      y2={y}
                      stroke={colour}
                      strokeWidth="7"
                      strokeLinecap="round"
                    />
                    {clipped && (
                      <path
                        d={`M${x(xMax) - 2} ${y - 6}L${x(xMax) + 6} ${y}L${x(xMax) - 2} ${y + 6}Z`}
                        fill={colour}
                      />
                    )}
                    <circle
                      cx={x(row.share)}
                      cy={y}
                      r="5.5"
                      fill="var(--foreground)"
                      stroke="var(--card)"
                      strokeWidth="2"
                    />
                  </>
                )}
                <text
                  x={WIDTH - 4}
                  y={y}
                  dy="0.35em"
                  textAnchor="end"
                  fontSize="13"
                  fill="var(--muted-foreground)"
                >
                  {report.rolls > 0
                    ? formatRelative(row.relative, locale)
                    : '–'}
                </text>
              </g>
            );
          })}
        </svg>
      </LabFrame>
      <p
        role="status"
        className="min-h-5 text-sm text-muted-foreground tabular"
        data-testid="lab-intervals-detail"
      >
        {shown && report.rolls > 0
          ? t('lab.intervals.detail', {
              face: shown.label,
              count: shown.count,
              share: formatPercent(shown.share, locale),
              lower: formatPercent(shown.lower, locale),
              upper: formatPercent(shown.upper, locale),
            })
          : ''}
      </p>
    </div>
  );
}

'use client';

import { useState } from 'react';

import { DataTable } from '@/components/charts/ChartFrame';
import type { Face } from '@/engine/dice';
import type { SequentialReport } from '@/engine/sequential';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber } from '@/lib/format';

import { Formula, Inputs } from '../ui/Info';
import {
  BiasLegend,
  LabFrame,
  biasFill,
  formatRelative,
  residual,
} from './LabFrame';

/** The cross net of a cube: face index → column and row. Opposite faces of a standard d6 (sum 7) stay opposite. */
const D6_NET: readonly (readonly [number, number])[] = [
  [1, 1], // 1, the front
  [1, 0], // 2 above it
  [0, 1], // 3 to the left
  [2, 1], // 4 to the right
  [1, 2], // 5 below
  [3, 1], // 6 at the back
];

/** Pip positions on a 3 × 3 grid, per face value 1–6. */
const PIPS: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  1: [[1, 1]],
  2: [
    [0, 0],
    [2, 2],
  ],
  3: [
    [0, 0],
    [1, 1],
    [2, 2],
  ],
  4: [
    [0, 0],
    [2, 0],
    [0, 2],
    [2, 2],
  ],
  5: [
    [0, 0],
    [2, 0],
    [1, 1],
    [0, 2],
    [2, 2],
  ],
  6: [
    [0, 0],
    [2, 0],
    [0, 1],
    [2, 1],
    [0, 2],
    [2, 2],
  ],
};

/** How strongly a face is coloured: its residual in standard deviations, full at 3σ – noise stays pale. */
function strength(z: number): number {
  return Math.min(1, Math.abs(z) / 3);
}

/** The die unfolded (a cube net for a d6, a ring for any other die), each face coloured by how far off it is. */
export function DieNet({
  faces,
  report,
}: {
  faces: readonly Face[];
  report: SequentialReport;
}) {
  const { t, locale } = useI18n();
  const [active, setActive] = useState<number>();
  const cube = faces.length === 6;
  const rows = report.faceReports.map((face, index) => ({
    ...face,
    label: String(faces[index]),
    z: residual(face.count, report.rolls, faces.length),
  }));
  const shown = active === undefined ? undefined : rows[active];

  const table = (
    <DataTable
      caption={t('lab.net.title')}
      columns={[t('lab.face'), t('session.rolled'), t('lab.relative'), 'σ']}
      rows={rows.map((row) => [
        row.label,
        formatNumber(row.count, locale),
        formatRelative(row.relative, locale),
        formatNumber(row.z, locale, 2),
      ])}
    />
  );

  return (
    <div className="space-y-3">
      <LabFrame
        title={t('lab.net.title')}
        description={t(
          cube ? 'lab.net.descriptionCube' : 'lab.net.descriptionRing',
        )}
        testId="lab-net"
        table={table}
        legend={<BiasLegend />}
        info={
          <>
            <p>{t('lab.net.info')}</p>
            <Formula>
              {
                'zᵢ = (xᵢ − n/k) / √(n · 1/k · (1 − 1/k));  colour ∝ min(1, |zᵢ|/3)'
              }
            </Formula>
            <Inputs
              rows={[
                ['n', formatNumber(report.rolls, locale)],
                ['k', String(faces.length)],
              ]}
            />
          </>
        }
      >
        {cube ? (
          <CubeNet rows={rows} active={active} onActive={setActive} />
        ) : (
          <Ring
            rows={rows}
            active={active}
            onActive={setActive}
            rolls={report.rolls}
          />
        )}
      </LabFrame>
      <p
        role="status"
        className="min-h-5 text-sm text-muted-foreground tabular"
        data-testid="lab-net-detail"
      >
        {shown
          ? t('lab.net.detail', {
              face: shown.label,
              count: shown.count,
              relative: formatRelative(shown.relative, locale),
              z: formatNumber(shown.z, locale, 1),
            })
          : ''}
      </p>
    </div>
  );
}

interface NetRow {
  readonly label: string;
  readonly count: number;
  readonly relative: number;
  readonly z: number;
  readonly flag?: 'often' | 'rarely';
}

function CubeNet({
  rows,
  active,
  onActive,
}: {
  rows: readonly NetRow[];
  active: number | undefined;
  onActive: (index: number | undefined) => void;
}) {
  const { locale } = useI18n();
  const size = 120;
  const gap = 6;
  const width = 4 * size + 3 * gap;
  const height = 3 * size + 2 * gap;
  return (
    <svg
      viewBox={`-4 -4 ${width + 8} ${height + 8}`}
      className="mx-auto h-auto w-full max-w-lg touch-pan-y select-none"
      aria-hidden="true"
      onPointerLeave={(event) =>
        event.pointerType === 'mouse' && onActive(undefined)
      }
    >
      {rows.map((row, index) => {
        const [column, line] = D6_NET[index];
        const left = column * (size + gap);
        const top = line * (size + gap);
        const value = Number(row.label);
        const pips = Number.isInteger(value) ? PIPS[value] : undefined;
        const ink = strength(row.z) > 0.6 ? 'var(--card)' : 'var(--foreground)';
        return (
          <g
            key={index}
            transform={`translate(${left} ${top})`}
            onPointerEnter={() => onActive(index)}
            onPointerDown={() => onActive(index)}
            opacity={active === undefined || active === index ? 1 : 0.55}
            className="transition-opacity"
          >
            <rect
              width={size}
              height={size}
              rx="18"
              fill={biasFill(row.z, strength(row.z))}
              stroke={row.flag ? 'var(--foreground)' : 'var(--control-border)'}
              strokeWidth={row.flag ? 4 : 1.5}
              className="transition-[fill] duration-300"
            />
            {pips ? (
              pips.map(([px, py]) => (
                <circle
                  key={`${px}-${py}`}
                  cx={28 + px * 32}
                  cy={24 + py * 26}
                  r="8"
                  fill={ink}
                />
              ))
            ) : (
              <text
                x={size / 2}
                y={50}
                textAnchor="middle"
                fontSize="34"
                fontWeight="700"
                fill={ink}
              >
                {row.label}
              </text>
            )}
            <text
              x={size / 2}
              y={size - 12}
              textAnchor="middle"
              fontSize="17"
              fontWeight="600"
              fill={ink}
            >
              {formatRelative(row.relative, locale)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function Ring({
  rows,
  active,
  onActive,
  rolls,
}: {
  rows: readonly NetRow[];
  active: number | undefined;
  onActive: (index: number | undefined) => void;
  rolls: number;
}) {
  const { locale } = useI18n();
  const size = 440;
  const centre = size / 2;
  const inner = 92;
  const expectedRadius = 150;
  // The segment reaches out in proportion to the face's share: at the dashed circle it is exactly fair.
  const reach = (relative: number) =>
    inner +
    Math.min(1.7, Math.max(0.05, 1 + relative)) * (expectedRadius - inner);
  const count = rows.length;
  const step = (2 * Math.PI) / count;
  const point = (radius: number, angle: number) =>
    [
      centre + radius * Math.sin(angle),
      centre - radius * Math.cos(angle),
    ] as const;
  const arc = (r0: number, r1: number, a0: number, a1: number) => {
    const [x0, y0] = point(r1, a0);
    const [x1, y1] = point(r1, a1);
    const [x2, y2] = point(r0, a1);
    const [x3, y3] = point(r0, a0);
    const large = a1 - a0 > Math.PI ? 1 : 0;
    return `M${x0} ${y0}A${r1} ${r1} 0 ${large} 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 ${large} 0 ${x3} ${y3}Z`;
  };
  const labelRadius = 200;
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="mx-auto h-auto w-full max-w-md touch-pan-y select-none"
      aria-hidden="true"
      onPointerLeave={(event) =>
        event.pointerType === 'mouse' && onActive(undefined)
      }
    >
      {rows.map((row, index) => {
        const a0 = index * step + 0.012;
        const a1 = (index + 1) * step - 0.012;
        const [lx, ly] = point(labelRadius, (a0 + a1) / 2);
        return (
          <g
            key={index}
            onPointerEnter={() => onActive(index)}
            onPointerDown={() => onActive(index)}
            opacity={active === undefined || active === index ? 1 : 0.5}
            className="transition-opacity"
          >
            <path d={arc(inner, labelRadius + 18, a0, a1)} fill="transparent" />
            <path
              d={arc(
                inner,
                rolls > 0 ? reach(row.relative) : expectedRadius,
                a0,
                a1,
              )}
              fill={biasFill(row.z, strength(row.z))}
              stroke={row.flag ? 'var(--foreground)' : 'var(--card)'}
              strokeWidth={row.flag ? 3 : 1.5}
              className="transition-[fill] duration-300"
            />
            <text
              x={lx}
              y={ly}
              dy="0.35em"
              textAnchor="middle"
              fontSize={count > 12 ? 15 : 18}
              fontWeight="700"
              fill="var(--foreground)"
            >
              {row.label}
            </text>
          </g>
        );
      })}
      <circle
        cx={centre}
        cy={centre}
        r={expectedRadius}
        fill="none"
        stroke="var(--chart-expected)"
        strokeWidth="1.5"
        strokeDasharray="5 4"
        pointerEvents="none"
      />
      <text
        x={centre}
        y={centre - 6}
        textAnchor="middle"
        fontSize="30"
        fontWeight="700"
        fill="var(--foreground)"
      >
        {formatNumber(rolls, locale)}
      </text>
      <text
        x={centre}
        y={centre + 20}
        textAnchor="middle"
        fontSize="14"
        fill="var(--muted-foreground)"
      >
        {`d${count}`}
      </text>
    </svg>
  );
}

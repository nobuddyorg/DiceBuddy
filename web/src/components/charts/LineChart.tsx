'use client';

import { useState } from 'react';

import { useI18n } from '@/i18n/useI18n';

import { ChartFrame, DataTable, Tooltip } from './ChartFrame';
import { useChartWidth } from './useChartWidth';
import {
  chartHeight,
  extent,
  linearScale,
  nearestIndex,
  niceTicks,
  seriesStyle,
  type Marker,
} from './scale';

export interface Point {
  readonly x: number;
  readonly y: number;
  /** What the point stands for in the tooltip, e.g. the roll behind it. */
  readonly note?: string;
}

export interface Series {
  readonly name: string;
  readonly points: readonly Point[];
  /** Index into the shared series styles; defaults to the series' position. */
  readonly style?: number;
}

/** A shaded range around zero or a curve: ±1σ and ±2σ, drawn behind the lines. */
export interface Band {
  readonly name: string;
  readonly x: readonly number[];
  readonly lower: readonly number[];
  readonly upper: readonly number[];
  readonly strength: 1 | 2;
}

/** The drawing's width before the chart has been measured, and its least and greatest height. */
const FALLBACK_WIDTH = 640;
const MIN_HEIGHT = 200;
const MAX_HEIGHT = 260;
const MARGIN = { top: 12, right: 12, bottom: 28, left: 48 };

function MarkerShape({
  marker,
  x,
  y,
  colour,
}: {
  marker: Marker;
  x: number;
  y: number;
  colour: string;
}) {
  const size = 3.5;
  if (marker === 'square')
    return (
      <rect
        x={x - size}
        y={y - size}
        width={size * 2}
        height={size * 2}
        fill={colour}
      />
    );
  if (marker === 'triangle')
    return (
      <path
        d={`M${x} ${y - size - 1}L${x + size + 1} ${y + size}L${x - size - 1} ${y + size}Z`}
        fill={colour}
      />
    );
  if (marker === 'diamond')
    return (
      <path
        d={`M${x} ${y - size - 1}L${x + size + 1} ${y}L${x} ${y + size + 1}L${x - size - 1} ${y}Z`}
        fill={colour}
      />
    );
  if (marker === 'cross')
    return (
      <path
        d={`M${x - size} ${y - size}L${x + size} ${y + size}M${x - size} ${y + size}L${x + size} ${y - size}`}
        stroke={colour}
        strokeWidth="2"
      />
    );
  if (marker === 'plus')
    return (
      <path
        d={`M${x - size} ${y}L${x + size} ${y}M${x} ${y - size}L${x} ${y + size}`}
        stroke={colour}
        strokeWidth="2"
      />
    );
  return <circle cx={x} cy={y} r={size} fill={colour} />;
}

export function LineChart({
  title,
  description,
  series,
  bands = [],
  xName,
  formatX = String,
  formatTick = formatX,
  formatY,
  zeroLine,
  showMarkers,
  testId,
}: {
  title: string;
  description: string;
  series: readonly Series[];
  bands?: readonly Band[];
  xName: string;
  formatX?: (x: number) => string;
  /** The names under the axis, where they differ from a point's name (a range of totals is named "1,300–1,349"). */
  formatTick?: (x: number) => string;
  formatY: (y: number) => string;
  zeroLine?: boolean;
  showMarkers?: boolean;
  testId?: string;
}) {
  const { t } = useI18n();
  // Drawn in the page's own pixels, so its labels keep their size on a phone.
  const [svgRef, width] = useChartWidth<SVGSVGElement>(FALLBACK_WIDTH);
  const height = chartHeight(width, MIN_HEIGHT, MAX_HEIGHT);
  const [hoverX, setHoverX] = useState<number>();
  const xs = [
    ...new Set([
      ...series.flatMap((s) => s.points.map((p) => p.x)),
      ...bands.flatMap((b) => b.x),
    ]),
  ].sort((a, b) => a - b);
  const ys = [
    ...series.flatMap((s) => s.points.map((p) => p.y)),
    ...bands.flatMap((b) => [...b.lower, ...b.upper]),
  ];
  const [xMin, xMax] = xs.length ? [xs[0], xs[xs.length - 1]] : [0, 1];
  const [yMin, yMax] = extent(ys, zeroLine ? [0] : []);
  const x = linearScale([xMin, xMax], [MARGIN.left, width - MARGIN.right]);
  const y = linearScale([yMin, yMax], [height - MARGIN.bottom, MARGIN.top]);
  const yTicks = niceTicks(yMin, yMax, 5);
  const xTicks = niceTicks(xMin, xMax, 6).filter(
    (tick) => Number.isInteger(tick) || xMax - xMin < 10,
  );
  const path = (points: readonly Point[]) =>
    points
      .map(
        (p, i) => `${i ? 'L' : 'M'}${x(p.x).toFixed(1)} ${y(p.y).toFixed(1)}`,
      )
      .join('');
  const bandPath = (band: Band) =>
    `${band.x.map((bx, i) => `${i ? 'L' : 'M'}${x(bx).toFixed(1)} ${y(band.upper[i]).toFixed(1)}`).join('')}${[
      ...band.x,
    ]
      .map((bx, i) => [bx, i] as const)
      .reverse()
      .map(([bx, i]) => `L${x(bx).toFixed(1)} ${y(band.lower[i]).toFixed(1)}`)
      .join('')}Z`;
  const markers = showMarkers ?? xs.length <= 60;

  const legend = (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {series.map((s, index) => {
        const style = seriesStyle(s.style ?? index);
        return (
          <li key={s.name} className="flex items-center gap-1.5">
            <svg width="26" height="12" aria-hidden="true">
              <line
                x1="1"
                x2="25"
                y1="6"
                y2="6"
                stroke={style.colour}
                strokeWidth="2.5"
                strokeDasharray={style.dash}
              />
              <MarkerShape
                marker={style.marker}
                x={13}
                y={6}
                colour={style.colour}
              />
            </svg>
            {s.name}
          </li>
        );
      })}
      {bands.map((band) => (
        <li key={band.name} className="flex items-center gap-1.5">
          <span
            className="inline-block h-3 w-4 rounded-sm"
            style={{ background: `var(--chart-band-${band.strength})` }}
            aria-hidden="true"
          />
          {band.name}
        </li>
      ))}
    </ul>
  );

  const valueAt = (points: readonly Point[], at: number) =>
    points.find((p) => p.x === at);
  const table = (
    <DataTable
      caption={title}
      columns={[
        xName,
        ...series.map((s) => s.name),
        ...bands.map((b) => b.name),
      ]}
      rows={xs.map((at) => [
        formatX(at),
        ...series.map((s) => {
          const point = valueAt(s.points, at);
          return point ? formatY(point.y) : '–';
        }),
        ...bands.map((band) => {
          const index = band.x.indexOf(at);
          return index === -1
            ? '–'
            : `${formatY(band.lower[index])} … ${formatY(band.upper[index])}`;
        }),
      ])}
    />
  );

  const pick = (clientX: number, element: SVGSVGElement) => {
    if (xs.length === 0) return;
    const box = element.getBoundingClientRect();
    const position = ((clientX - box.left) / box.width) * width;
    setHoverX(xs[nearestIndex(xs.map(x), position)]);
  };

  return (
    <ChartFrame
      title={title}
      description={description}
      legend={legend}
      table={table}
      testId={testId}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full touch-pan-y select-none"
        onPointerMove={(event) => pick(event.clientX, event.currentTarget)}
        onPointerDown={(event) => pick(event.clientX, event.currentTarget)}
        onPointerLeave={(event) =>
          event.pointerType === 'mouse' && setHoverX(undefined)
        }
        aria-hidden="true"
      >
        {bands.map((band) => (
          <path
            key={band.name}
            d={bandPath(band)}
            fill={`var(--chart-band-${band.strength})`}
          />
        ))}
        {yTicks.map((tick) => (
          <g key={tick}>
            <line
              x1={MARGIN.left}
              x2={width - MARGIN.right}
              y1={y(tick)}
              y2={y(tick)}
              stroke={
                tick === 0 && zeroLine
                  ? 'var(--control-border)'
                  : 'var(--border)'
              }
            />
            <text
              x={MARGIN.left - 6}
              y={y(tick)}
              dy="0.32em"
              textAnchor="end"
              fontSize="11"
              fill="var(--muted-foreground)"
            >
              {formatY(tick)}
            </text>
          </g>
        ))}
        {xTicks.map((tick) => (
          <text
            key={tick}
            x={x(tick)}
            y={height - MARGIN.bottom + 16}
            textAnchor="middle"
            fontSize="11"
            fill="var(--muted-foreground)"
          >
            {formatTick(tick)}
          </text>
        ))}
        {series.map((s, index) => {
          const style = seriesStyle(s.style ?? index);
          return (
            <g key={s.name}>
              <path
                d={path(s.points)}
                fill="none"
                stroke={style.colour}
                strokeWidth="2.5"
                strokeDasharray={style.dash}
                strokeLinejoin="round"
              />
              {markers &&
                s.points.map((p) => (
                  <MarkerShape
                    key={p.x}
                    marker={style.marker}
                    x={x(p.x)}
                    y={y(p.y)}
                    colour={style.colour}
                  />
                ))}
            </g>
          );
        })}
        {hoverX !== undefined && (
          <line
            x1={x(hoverX)}
            x2={x(hoverX)}
            y1={MARGIN.top}
            y2={height - MARGIN.bottom}
            stroke="var(--control-border)"
            strokeDasharray="3 3"
          />
        )}
      </svg>
      {hoverX !== undefined && (
        <Tooltip x={x(hoverX) / width}>
          <div className="font-bold">
            {xName} {formatX(hoverX)}
          </div>
          {series.map((s) => {
            const point = valueAt(s.points, hoverX);
            return (
              point && (
                <div key={s.name}>
                  {s.name}: {formatY(point.y)}
                  {point.note && (
                    <span className="block text-muted-foreground">
                      {point.note}
                    </span>
                  )}
                </div>
              )
            );
          })}
          {bands.map((band) => {
            const index = band.x.indexOf(hoverX);
            return (
              index !== -1 && (
                <div key={band.name} className="text-muted-foreground">
                  {band.name}: {formatY(band.lower[index])} …{' '}
                  {formatY(band.upper[index])}
                </div>
              )
            );
          })}
        </Tooltip>
      )}
      {series.every((s) => s.points.length === 0) && (
        <p className="text-sm text-muted-foreground">{t('chart.empty')}</p>
      )}
    </ChartFrame>
  );
}

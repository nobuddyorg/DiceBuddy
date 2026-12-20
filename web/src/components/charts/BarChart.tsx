'use client';

import { useId, useState } from 'react';

import { useI18n } from '@/i18n/useI18n';

import { ChartFrame, DataTable, Tooltip } from './ChartFrame';
import { useChartWidth } from './useChartWidth';
import { chartHeight, linearScale, niceTicks } from './scale';

export interface Bar {
  /** The bar's full name, for the table and the tooltip: "7", or a range of totals "1,300–1,349". */
  readonly label: string;
  /** A shorter name under the axis, where a range's full name does not fit ("1,300"). Defaults to the label. */
  readonly tick?: string;
  readonly value: number;
  /** The expected value, drawn as a marker over the bar. */
  readonly expected?: number;
  /** Bars in the chosen range: accent colour and a hatch, so the range shows without colour too. */
  readonly highlighted?: boolean;
  /** For a bar the chosen range cuts through: the part of its value inside the range, hatched from the bottom. */
  readonly highlightedPart?: number;
}

/** The drawing's width before the chart has been measured, and its least and greatest height. */
const FALLBACK_WIDTH = 640;
const MIN_HEIGHT = 180;
const MAX_HEIGHT = 240;
const MARGIN = { top: 12, right: 8, bottom: 28, left: 44 };

export function BarChart({
  title,
  description,
  bars,
  valueName,
  expectedName,
  formatValue,
  testId,
  onPick,
}: {
  title: string;
  description: string;
  bars: readonly Bar[];
  valueName: string;
  expectedName?: string;
  formatValue: (value: number) => string;
  testId?: string;
  /**
   * A click on a bar picks it (the Calculator asks about the total clicked). The pointer's way in only: the drawing is
   * hidden from assistive technology, so whatever a click sets has its own field too.
   */
  onPick?: (index: number) => void;
}) {
  const { t } = useI18n();
  // Drawn in the page's own pixels, so its labels keep their size on a phone.
  const [svgRef, width] = useChartWidth<SVGSVGElement>(FALLBACK_WIDTH);
  const height = chartHeight(width, MIN_HEIGHT, MAX_HEIGHT);
  const hatchId = useId();
  const [hovered, setHovered] = useState<number>();
  const top =
    Math.max(...bars.map((bar) => Math.max(bar.value, bar.expected ?? 0)), 0) ||
    1;
  const ticks = niceTicks(0, top, 4);
  const yMax = Math.max(top, ticks.at(-1) ?? top);
  const y = linearScale([0, yMax], [height - MARGIN.bottom, MARGIN.top]);
  const slot = (width - MARGIN.left - MARGIN.right) / Math.max(1, bars.length);
  const barWidth = Math.max(1, slot * 0.78);
  const axisNames = bars.map((bar) => bar.tick ?? bar.label);
  // Every n-th name under the axis, so that the longest fits its slots (about 6.5 units per character at 11 px).
  const longest = Math.max(0, ...axisNames.map((name) => name.length));
  const labelEvery = Math.max(
    Math.ceil(bars.length / 16),
    Math.ceil((longest * 6.5 + 6) / slot),
  );
  const hasExpected = bars.some((bar) => bar.expected !== undefined);
  const hasHighlight = bars.some(
    (bar) => bar.highlighted || (bar.highlightedPart ?? 0) > 0,
  );

  const legend = (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <li className="flex items-center gap-1.5">
        <span
          className="inline-block h-3 w-3 rounded-sm"
          style={{ background: 'var(--chart-bar)' }}
          aria-hidden="true"
        />
        {valueName}
      </li>
      {hasHighlight && (
        <li className="flex items-center gap-1.5">
          <svg width="12" height="12" aria-hidden="true">
            <rect width="12" height="12" fill={`url(#${hatchId})`} />
          </svg>
          {t('chart.highlighted')}
        </li>
      )}
      {hasExpected && expectedName && (
        <li className="flex items-center gap-1.5">
          <span
            className="inline-block h-0.5 w-4"
            style={{ background: 'var(--chart-expected)' }}
            aria-hidden="true"
          />
          {expectedName}
        </li>
      )}
    </ul>
  );

  const columns = [
    t('chart.value'),
    valueName,
    ...(hasExpected && expectedName ? [expectedName] : []),
    ...(hasHighlight ? [t('chart.highlighted')] : []),
  ];
  const table = (
    <DataTable
      caption={title}
      columns={columns}
      rows={bars.map((bar) => [
        bar.label,
        formatValue(bar.value),
        ...(hasExpected && expectedName
          ? [bar.expected === undefined ? '–' : formatValue(bar.expected)]
          : []),
        ...(hasHighlight
          ? [
              bar.highlighted
                ? '✓'
                : bar.highlightedPart
                  ? formatValue(bar.highlightedPart)
                  : '',
            ]
          : []),
      ])}
    />
  );

  const barAt = (clientX: number, element: SVGSVGElement) => {
    const box = element.getBoundingClientRect();
    const position = ((clientX - box.left) / box.width) * width;
    const index = Math.floor((position - MARGIN.left) / slot);
    return index >= 0 && index < bars.length ? index : undefined;
  };
  const pick = (clientX: number, element: SVGSVGElement) =>
    setHovered(barAt(clientX, element));

  const active = hovered === undefined ? undefined : bars[hovered];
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
        className={`h-auto w-full touch-pan-y select-none ${onPick ? 'cursor-pointer' : ''}`}
        onClick={
          onPick
            ? (event) => {
                const index = barAt(event.clientX, event.currentTarget);
                if (index !== undefined) onPick(index);
              }
            : undefined
        }
        onPointerMove={(event) => pick(event.clientX, event.currentTarget)}
        onPointerDown={(event) => pick(event.clientX, event.currentTarget)}
        onPointerLeave={(event) =>
          event.pointerType === 'mouse' && setHovered(undefined)
        }
        aria-hidden="true"
      >
        <defs>
          <pattern
            id={hatchId}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="6" height="6" fill="var(--chart-highlight)" />
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="6"
              stroke="var(--card)"
              strokeWidth="1.5"
            />
          </pattern>
        </defs>
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={MARGIN.left}
              x2={width - MARGIN.right}
              y1={y(tick)}
              y2={y(tick)}
              stroke="var(--border)"
            />
            <text
              x={MARGIN.left - 6}
              y={y(tick)}
              dy="0.32em"
              textAnchor="end"
              fontSize="11"
              fill="var(--muted-foreground)"
            >
              {formatValue(tick)}
            </text>
          </g>
        ))}
        {bars.map((bar, index) => {
          const x = MARGIN.left + index * slot + (slot - barWidth) / 2;
          return (
            <g
              key={`${bar.label}-${index}`}
              opacity={hovered === undefined || hovered === index ? 1 : 0.55}
            >
              <rect
                x={x}
                y={y(bar.value)}
                width={barWidth}
                height={Math.max(0, y(0) - y(bar.value))}
                fill={bar.highlighted ? `url(#${hatchId})` : 'var(--chart-bar)'}
                rx={Math.min(3, barWidth / 4)}
              />
              {!bar.highlighted && (bar.highlightedPart ?? 0) > 0 && (
                <rect
                  x={x}
                  y={y(bar.highlightedPart ?? 0)}
                  width={barWidth}
                  height={Math.max(0, y(0) - y(bar.highlightedPart ?? 0))}
                  fill={`url(#${hatchId})`}
                  rx={Math.min(3, barWidth / 4)}
                />
              )}
              {bar.expected !== undefined && (
                <line
                  x1={x - 1}
                  x2={x + barWidth + 1}
                  y1={y(bar.expected)}
                  y2={y(bar.expected)}
                  stroke="var(--chart-expected)"
                  strokeWidth="2.5"
                />
              )}
              {index % labelEvery === 0 && (
                <text
                  x={x + barWidth / 2}
                  y={height - MARGIN.bottom + 16}
                  textAnchor="middle"
                  fontSize="11"
                  fill="var(--muted-foreground)"
                >
                  {axisNames[index]}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {active && (
        <Tooltip x={(MARGIN.left + (hovered ?? 0) * slot + slot / 2) / width}>
          <div className="font-bold">{active.label}</div>
          <div>
            {valueName}: {formatValue(active.value)}
          </div>
          {active.expected !== undefined && expectedName && (
            <div>
              {expectedName}: {formatValue(active.expected)}
            </div>
          )}
        </Tooltip>
      )}
    </ChartFrame>
  );
}

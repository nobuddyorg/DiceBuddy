'use client';

import { useId, useState } from 'react';

import { useI18n } from '@/i18n/useI18n';

/** Title, the chart, its legend and the "show as table" switch every chart shares. */
export function ChartFrame({
  title,
  description,
  legend,
  table,
  children,
  testId,
}: {
  title: string;
  description: string;
  legend?: React.ReactNode;
  table: React.ReactNode;
  children: React.ReactNode;
  testId?: string;
}) {
  const { t } = useI18n();
  const [showTable, setShowTable] = useState(false);
  const tableId = useId();
  return (
    <figure className="space-y-2" data-testid={testId}>
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-muted-foreground">
          {title}
        </span>
        <button
          type="button"
          className="-mx-2 min-h-11 rounded-md px-2 text-sm font-semibold text-accent underline-offset-4 hover:underline print:hidden"
          aria-expanded={showTable}
          aria-controls={tableId}
          onClick={() => setShowTable((value) => !value)}
          data-testid={testId ? `${testId}-table-toggle` : undefined}
        >
          {showTable ? t('chart.hideTable') : t('chart.showTable')}
        </button>
      </figcaption>
      <div
        role="img"
        aria-label={`${title}. ${description}`}
        className="relative"
      >
        {children}
      </div>
      {legend}
      <div
        id={tableId}
        hidden={!showTable}
        className="max-h-80 overflow-auto rounded-md border border-border"
      >
        {showTable && table}
      </div>
    </figure>
  );
}

export function DataTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: readonly string[];
  rows: readonly (readonly React.ReactNode[])[];
}) {
  return (
    <table className="w-full text-sm tabular">
      <caption className="sr-only">{caption}</caption>
      <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
        <tr>
          {columns.map((column) => (
            <th
              key={column}
              scope="col"
              className="px-3 py-1.5 text-left font-semibold"
            >
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index} className="border-t border-border">
            {row.map((cell, cellIndex) =>
              cellIndex === 0 ? (
                <th
                  key={cellIndex}
                  scope="row"
                  className="px-3 py-1 text-left font-semibold"
                >
                  {cell}
                </th>
              ) : (
                <td key={cellIndex} className="px-3 py-1">
                  {cell}
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The tooltip box, placed over the chart at a fraction of its width. */
export function Tooltip({
  x,
  children,
}: {
  x: number;
  children: React.ReactNode;
}) {
  return (
    <div
      role="status"
      className="pointer-events-none absolute top-1 z-10 max-w-[70%] rounded-md border border-control-border bg-card px-3 py-2 text-xs shadow-xl shadow-black/20 tabular"
      style={
        x > 0.5
          ? { right: `${(1 - x) * 100 + 2}%` }
          : { left: `${x * 100 + 2}%` }
      }
      data-testid="chart-tooltip"
    >
      {children}
    </div>
  );
}

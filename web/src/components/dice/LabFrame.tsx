'use client';

import { useId, useState } from 'react';

import type { SequentialReport } from '@/engine/sequential';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber } from '@/lib/format';

import { InfoButton } from '../ui/Info';

/**
 * The fairness lab's chart frame: title, the info button that explains how it is made (a chart is a figure too, so it
 * carries data-figure), the chart, its legend and a table with the same numbers.
 */
export function LabFrame({
  title,
  description,
  info,
  legend,
  table,
  children,
  testId,
}: {
  title: string;
  description: string;
  info: React.ReactNode;
  legend?: React.ReactNode;
  table: React.ReactNode;
  children: React.ReactNode;
  testId?: string;
}) {
  const { t } = useI18n();
  const [showTable, setShowTable] = useState(false);
  const tableId = useId();
  return (
    <figure className="space-y-2" data-figure data-testid={testId}>
      <figcaption className="flex flex-wrap items-center justify-between gap-x-2">
        <span className="text-sm font-medium text-muted-foreground">
          {title}
        </span>
        <span className="ml-auto flex items-center gap-1">
          <button
            type="button"
            className="min-h-11 whitespace-nowrap rounded-md px-2 text-sm font-semibold text-accent underline-offset-4 hover:underline"
            aria-expanded={showTable}
            aria-controls={tableId}
            onClick={() => setShowTable((value) => !value)}
            data-testid={testId ? `${testId}-table-toggle` : undefined}
          >
            {showTable ? t('chart.hideTable') : t('chart.showTable')}
          </button>
          <InfoButton title={title}>{info}</InfoButton>
        </span>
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

/** Over-represented faces lean to the warm series colour, under-represented to the cool one, fair stays neutral. */
export function biasFill(direction: number, strength: number): string {
  const share = Math.round(Math.min(1, Math.max(0, strength)) * 100);
  const hue = direction >= 0 ? 'var(--series-2)' : 'var(--series-1)';
  return `color-mix(in oklab, ${hue} ${share}%, var(--muted))`;
}

/** The legend of the diverging bias colours, with words, so it never relies on colour alone. */
export function BiasLegend() {
  const { t } = useI18n();
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <li className="flex items-center gap-1.5">
        <span
          className="inline-block h-3 w-3 rounded-sm"
          style={{ background: biasFill(-1, 1) }}
          aria-hidden="true"
        />
        {t('lab.legend.rarely')}
      </li>
      <li className="flex items-center gap-1.5">
        <span
          className="inline-block h-3 w-3 rounded-sm border border-control-border"
          style={{ background: 'var(--muted)' }}
          aria-hidden="true"
        />
        {t('lab.legend.fair')}
      </li>
      <li className="flex items-center gap-1.5">
        <span
          className="inline-block h-3 w-3 rounded-sm"
          style={{ background: biasFill(1, 1) }}
          aria-hidden="true"
        />
        {t('lab.legend.often')}
      </li>
    </ul>
  );
}

/** A tolerance or bound in whole percent: 10 %, 25 %, 50 %. */
export function wholePercent(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(value);
}

/** The bias interval in whole percent: "≤ 38 %" while no bias is ruled in, "12 % – 40 %" once one is. */
export function biasRange(
  lower: number,
  upper: number,
  locale: string,
): { lower?: string; upper: string } {
  const capped = wholePercent(Math.min(9.99, upper), locale);
  return Math.round(lower * 100) === 0
    ? { upper: capped }
    : { lower: wholePercent(lower, locale), upper: capped };
}

/** +12 %, −8 %, 0 %: a share relative to fair. */
export function formatRelative(value: number, locale: string): string {
  const rounded = Math.round(value * 100);
  const text = new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(Math.abs(rounded) / 100);
  return rounded === 0 ? text : `${rounded > 0 ? '+' : '−'}${text}`;
}

/** An e-value as odds against fair: 3.2 : 1, 48 : 1, or "more than a million to 1". */
export function formatEvidence(logEvidence: number, locale: string): string {
  const value = Math.exp(logEvidence);
  if (value >= 1e6) return `> ${formatNumber(1e6, locale, 0)} : 1`;
  return `${formatNumber(value, locale, value < 10 ? 1 : 0)} : 1`;
}

/** A standardised residual: how many standard deviations a count is from its expectation. */
export function residual(count: number, rolls: number, faces: number): number {
  if (rolls === 0) return 0;
  const p = 1 / faces;
  return (count - rolls * p) / Math.sqrt(rolls * p * (1 - p));
}

/** The "largest bias" figure: up to how far the die can be off, or the range once a bias is shown. */
export function biasText(
  report: SequentialReport,
  locale: string,
  t: ReturnType<typeof useI18n>['t'],
): string {
  const range = biasRange(
    report.deviation.lower,
    report.deviation.upper,
    locale,
  );
  return range.lower === undefined
    ? t('lab.biasBound', { upper: range.upper })
    : t('lab.biasValue', { lower: range.lower, upper: range.upper });
}

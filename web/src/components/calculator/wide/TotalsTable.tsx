'use client';

import { useLayoutEffect, useRef } from 'react';

import { useI18n } from '@/i18n/useI18n';
import { formatBin, formatPercent } from '@/lib/format';
import type { Answer, ChartBar } from '@/state/calculator';

/**
 * Every total (or every count) of the answered pool with its chance exactly, at least and at most, beside the chart
 * on a wide screen. The row of the asked value is marked and kept in view; picking a row asks about it.
 */
export function TotalsTable({
  title,
  valueName,
  reply,
  bars,
  current,
  onPick,
}: {
  title: string;
  valueName: string;
  reply: Extract<Answer, { kind: 'answer' }>;
  bars: readonly ChartBar[];
  current: number;
  onPick: (value: number) => void;
}) {
  const { t, locale } = useI18n();
  const scroller = useRef<HTMLDivElement>(null);
  const marked = useRef<HTMLTableRowElement>(null);
  const { min, probabilities } = reply.distribution;
  // P(X ≤ x) for every x, so each row's "at most" and "at least" are one lookup.
  const below: number[] = [];
  probabilities.reduce((sum, p, index) => (below[index] = sum + p), 0);
  const atMost = (x: number) =>
    x < min ? 0 : below[Math.min(x - min, below.length - 1)];
  const currentIndex = bars.findIndex(
    ({ bin }) => current >= bin.from && current <= bin.to,
  );

  // The asked row in view inside the table's own scroll, without moving the page.
  useLayoutEffect(() => {
    const box = scroller.current;
    const row = marked.current;
    if (!box || !row) return;
    const top = row.offsetTop - box.clientHeight / 2 + row.clientHeight / 2;
    box.scrollTop = Math.max(0, top);
  }, [currentIndex]);

  return (
    <section
      className="surface card flex min-h-0 flex-col pt-4 pb-2"
      data-testid="calc-totals"
    >
      <h3 className="mb-2 px-5 text-sm font-semibold">{title}</h3>
      <div
        ref={scroller}
        className="relative max-h-[26rem] flex-1 overflow-auto"
        tabIndex={-1}
      >
        <table className="w-full text-sm whitespace-nowrap tabular">
          <caption className="sr-only">{title}</caption>
          <thead className="sticky top-0 bg-card text-xs text-muted-foreground shadow-[0_1px_0_var(--border)]">
            <tr>
              <th
                scope="col"
                className="py-1.5 pr-1 pl-5 text-left font-semibold"
              >
                {valueName}
              </th>
              <th
                scope="col"
                className="px-1.5 py-1.5 text-right font-semibold"
              >
                <span aria-hidden="true">=</span>
                <span className="sr-only">{t('calculator.exactly')}</span>
              </th>
              <th
                scope="col"
                className="px-1.5 py-1.5 text-right font-semibold"
              >
                <span aria-hidden="true">≥</span>
                <span className="sr-only">{t('calculator.atLeast')}</span>
              </th>
              <th
                scope="col"
                className="py-1.5 pr-4 pl-1.5 text-right font-semibold"
              >
                <span aria-hidden="true">≤</span>
                <span className="sr-only">{t('calculator.atMost')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {bars.map(({ bin, probability }, index) => {
              const on = index === currentIndex;
              return (
                <tr
                  key={`${bin.from}-${bin.to}`}
                  ref={on ? marked : undefined}
                  className={`border-t border-border ${on ? 'bg-muted font-bold' : ''}`}
                  aria-current={on ? 'true' : undefined}
                >
                  <th
                    scope="row"
                    className="py-0.5 pl-3 text-left font-[inherit]"
                  >
                    <button
                      type="button"
                      className="min-h-8 rounded-md px-2 text-left hover:bg-muted hover:underline"
                      onClick={() => onPick(bin.from)}
                      aria-label={t('calculator.askAbout', {
                        value: formatBin(bin, locale),
                      })}
                    >
                      {formatBin(bin, locale)}
                    </button>
                  </th>
                  <td className="px-1.5 text-right">
                    {formatPercent(probability, locale)}
                  </td>
                  <td className="px-1.5 text-right">
                    {formatPercent(1 - atMost(bin.from - 1), locale)}
                  </td>
                  <td className="pr-4 pl-1.5 text-right">
                    {formatPercent(atMost(bin.to), locale)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

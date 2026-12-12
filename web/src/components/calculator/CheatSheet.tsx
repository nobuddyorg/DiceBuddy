'use client';

import Link from 'next/link';
import { useState } from 'react';

import { BarChart } from '@/components/charts/BarChart';
import type { Pool } from '@/engine/dice';
import { summarize } from '@/engine/distribution';
import { formatPool } from '@/engine/notation';
import { useI18n } from '@/i18n/useI18n';
import {
  formatBin,
  formatBinTick,
  formatNumber,
  formatPercent,
} from '@/lib/format';
import { useAppState } from '@/state/AppState';
import { cachedSumDistribution } from '@/state/rolls';
import { addToSheet, sheetHasRoom, sheetRows } from '@/state/sheet';
import { MAX_SHEET_POOLS } from '@/storage/schema';

import { PoolBuilder } from '../roll/PoolBuilder';
import { Card } from '../ui/Card';
import {
  chipButton,
  primaryButton,
  quietButton,
  secondaryButton,
} from '../ui/classes';
import { Formula, InfoButton, Inputs } from '../ui/Info';

/**
 * A printable sheet of odds for the pools someone plays with: per pool a small chart and a table of exactly / at least
 * / at most. On screen it has its controls; printed (or saved as PDF through the browser's own print dialog, so nothing
 * leaves the device) only the sheet is left, black on white (globals.css, @media print).
 */
export function CheatSheet() {
  const { t } = useI18n();
  const app = useAppState();
  const sheet = app.settings.sheetPools;
  const [draft, setDraft] = useState('3d6');
  const setSheet = (next: readonly string[]) =>
    app.updateSettings({ sheetPools: next });
  const parsedDraft = app.parse(draft);
  const draftNotation =
    parsedDraft.ok && parsedDraft.pool.entries.length > 0
      ? formatPool(parsedDraft.pool)
      : undefined;
  const room = sheetHasRoom(sheet);
  // A favourite's name heads its pool on the sheet; any other pool is headed by its dice.
  const nameOf = (notation: string) =>
    app.savedPools.find((saved) => saved.notation === notation)?.name;

  return (
    <div className="space-y-4">
      <div className="space-y-4 print:hidden">
        <h1 className="text-2xl font-bold">{t('sheet.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('sheet.intro')}</p>
        <Card title={t('sheet.choose')} testId="sheet-controls">
          <PoolBuilder
            notation={draft}
            onChange={setDraft}
            testId="sheet-builder"
            label={t('sheet.pool')}
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={primaryButton}
              disabled={
                !room ||
                draftNotation === undefined ||
                sheet.includes(draftNotation)
              }
              onClick={() =>
                draftNotation && setSheet(addToSheet(sheet, [draftNotation]))
              }
              data-testid="sheet-add"
            >
              {t('sheet.add')}
            </button>
            {!room && (
              <span className="text-sm text-muted-foreground">
                {t('sheet.full', { max: MAX_SHEET_POOLS })}
              </span>
            )}
          </div>
          {app.savedPools.length > 0 && (
            <div className="mt-4" data-testid="sheet-favourites">
              <h3 className="text-sm font-semibold">{t('sheet.favourites')}</h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {app.savedPools.map((saved) => (
                  <button
                    key={saved.id}
                    type="button"
                    className={`${chipButton} [overflow-wrap:anywhere]`}
                    aria-pressed={sheet.includes(saved.notation)}
                    disabled={!room && !sheet.includes(saved.notation)}
                    onClick={() =>
                      setSheet(
                        sheet.includes(saved.notation)
                          ? sheet.filter((n) => n !== saved.notation)
                          : addToSheet(sheet, [saved.notation]),
                      )
                    }
                    data-testid="sheet-favourite"
                  >
                    {saved.name}
                  </button>
                ))}
                <button
                  type="button"
                  className={quietButton}
                  disabled={!room}
                  onClick={() =>
                    setSheet(
                      addToSheet(
                        sheet,
                        app.savedPools.map((saved) => saved.notation),
                      ),
                    )
                  }
                  data-testid="sheet-all-favourites"
                >
                  {t('sheet.allFavourites')}
                </button>
              </div>
            </div>
          )}
          {sheet.length > 0 && (
            <ul
              className="mt-4 divide-y divide-border"
              aria-label={t('sheet.onSheet')}
            >
              {sheet.map((notation, index) => (
                <li
                  key={notation}
                  className="flex items-center justify-between gap-2 py-1"
                  data-testid="sheet-entry"
                >
                  <span className="min-w-0 break-all font-mono text-sm">
                    {nameOf(notation) && (
                      <span className="mr-2 font-sans font-semibold">
                        {nameOf(notation)}
                      </span>
                    )}
                    {notation}
                  </span>
                  <span className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      className={quietButton}
                      disabled={index === 0}
                      onClick={() =>
                        setSheet(
                          sheet.map((n, i) =>
                            i === index - 1
                              ? notation
                              : i === index
                                ? sheet[index - 1]
                                : n,
                          ),
                        )
                      }
                      aria-label={t('sheet.up', { pool: notation })}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className={quietButton}
                      onClick={() =>
                        setSheet(sheet.filter((_, i) => i !== index))
                      }
                      aria-label={t('sheet.remove', { pool: notation })}
                      data-testid="sheet-remove"
                    >
                      ✕
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={primaryButton}
            disabled={sheet.length === 0}
            onClick={() => window.print()}
            data-testid="sheet-print"
          >
            {t('sheet.print')}
          </button>
          <Link href="/calculator/" className={secondaryButton}>
            {t('sheet.back')}
          </Link>
        </div>
        <p className="text-sm text-muted-foreground">{t('sheet.printHelp')}</p>
      </div>

      <section
        className="sheet space-y-4"
        aria-labelledby="sheet-heading"
        data-testid="sheet"
      >
        <header className="flex items-baseline justify-between gap-2 border-b border-border pb-2">
          <h2 id="sheet-heading" className="text-lg font-bold">
            {t('sheet.heading')}
          </h2>
          <span className="text-xs text-muted-foreground">DiceBuddy</span>
        </header>
        {sheet.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('sheet.empty')}</p>
        ) : (
          sheet.map((notation) => {
            const parsed = app.parse(notation);
            return (
              <SheetPool
                key={notation}
                notation={notation}
                name={nameOf(notation)}
                pool={parsed.ok ? parsed.pool : undefined}
              />
            );
          })
        )}
        <p className="text-xs text-muted-foreground">{t('sheet.footer')}</p>
      </section>
    </div>
  );
}

/** One pool on the sheet: its heading, a small chart and the table, kept together on one page when printed. */
function SheetPool({
  notation,
  name,
  pool,
}: {
  notation: string;
  name?: string;
  pool?: Pool;
}) {
  const { t, locale } = useI18n();
  const distribution = pool && cachedSumDistribution(pool);
  const title = name ? `${name} (${notation})` : notation;
  if (!distribution)
    return (
      <article
        className="sheet-pool border-t border-border pt-3 first-of-type:border-t-0 first-of-type:pt-0"
        data-testid="sheet-pool"
      >
        <h3 className="font-semibold">{title}</h3>
        <p className="text-sm text-muted-foreground">
          {t(pool ? 'sheet.symbols' : 'sheet.invalid')}
        </p>
      </article>
    );
  const rows = sheetRows(distribution);
  const summary = summarize(distribution);
  const ranged = rows.some((row) => row.bin.from !== row.bin.to);
  return (
    <article
      className="sheet-pool border-t border-border pt-3 first-of-type:border-t-0 first-of-type:pt-0"
      data-testid="sheet-pool"
    >
      <div className="mb-2 flex items-start justify-between gap-2" data-figure>
        <div>
          <h3 className="font-semibold">{title}</h3>
          <p className="text-xs text-muted-foreground">
            {t('sheet.summary', {
              min: formatNumber(summary.min, locale),
              max: formatNumber(summary.max, locale),
              mean: formatNumber(summary.mean, locale),
            })}
          </p>
        </div>
        <span className="print:hidden">
          <InfoButton title={t('sheet.infoTitle', { pool: notation })}>
            <p>{t('explain.sheet')}</p>
            <Formula>
              {
                'P(X = x),  P(X ≥ x) = Σ_{y ≥ x} P(X = y),  P(X ≤ x) = Σ_{y ≤ x} P(X = y)'
              }
            </Formula>
            <Inputs
              rows={[
                [t('explain.pool'), notation],
                [t('sheet.mean'), formatNumber(summary.mean, locale)],
              ]}
            />
          </InfoButton>
        </span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
        <table
          className="sheet-table w-full self-start text-sm tabular"
          data-testid="sheet-table"
        >
          <caption className="sr-only">
            {t('sheet.tableCaption', { pool: notation })}
          </caption>
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b border-border">
              <th scope="col" className="py-1 pr-2 text-left font-semibold">
                {t('sheet.total')}
              </th>
              <th scope="col" className="px-1 py-1 text-right font-semibold">
                {t('sheet.exactly')}
              </th>
              <th scope="col" className="px-1 py-1 text-right font-semibold">
                {t('sheet.atLeast')}
              </th>
              <th scope="col" className="py-1 pl-1 text-right font-semibold">
                {t('sheet.atMost')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={`${row.bin.from}-${row.bin.to}`}
                className="border-b border-border last:border-b-0"
              >
                <th scope="row" className="py-0.5 pr-2 text-left font-semibold">
                  {formatBin(row.bin, locale)}
                </th>
                <td className="px-1 py-0.5 text-right">
                  {formatPercent(row.exactly, locale)}
                </td>
                <td className="px-1 py-0.5 text-right">
                  {formatPercent(row.atLeast, locale)}
                </td>
                <td className="py-0.5 pl-1 text-right">
                  {formatPercent(row.atMost, locale)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="space-y-2">
          <BarChart
            title={t('sheet.chart', { pool: notation })}
            description={t('sheet.chartDescription')}
            bars={rows.map((row) => ({
              label: formatBin(row.bin, locale),
              tick: formatBinTick(row.bin, locale),
              value: row.exactly,
            }))}
            valueName={t('sheet.exactly')}
            formatValue={(value) => formatPercent(value, locale)}
          />
          {ranged && (
            <p className="text-xs text-muted-foreground">{t('sheet.ranged')}</p>
          )}
        </div>
      </div>
    </article>
  );
}

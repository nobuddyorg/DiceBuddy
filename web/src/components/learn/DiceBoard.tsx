'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { ChartFrame, DataTable } from '@/components/charts/ChartFrame';
import { boardModel, totalVariation, type BoardModel } from '@/engine/board';
import { isNumericPool } from '@/engine/dice';
import type { Distribution } from '@/engine/distribution';
import { formatPool } from '@/engine/notation';
import { rollPool, rollTotal } from '@/engine/random';
import { useI18n } from '@/i18n/useI18n';
import { useMediaQuery } from '@/lib/useClientValue';
import {
  formatBin,
  formatBinTick,
  formatNumber,
  formatPercent,
} from '@/lib/format';
import { useAppState } from '@/state/AppState';
import { cachedSumDistribution } from '@/state/rolls';

import { PoolBuilder } from '../roll/PoolBuilder';
import { Card } from '../ui/Card';
import { primaryButton, secondaryButton } from '../ui/classes';
import { Figure, Formula, Inputs } from '../ui/Info';
import { Segmented } from '../ui/Segmented';
import { BoardEngine, type BoardSpeed, type BoardStats } from './boardEngine';

const DROPS = [1, 10, 100, 1000] as const;
const SPEEDS: readonly BoardSpeed[] = ['slow', 'medium', 'fast'];
const EMPTY: BoardStats = {
  rolls: 0,
  counts: [],
  pending: 0,
  settled: true,
};
const LABEL_SEPARATOR = '\u0000';

const models = new WeakMap<Distribution, BoardModel>();
function cachedBoardModel(distribution: Distribution): BoardModel {
  let model = models.get(distribution);
  if (!model) {
    model = boardModel(distribution);
    models.set(distribution, model);
  }
  return model;
}

/**
 * The dice board: a Galton board where every ball is a real roll of the chosen dice, falling into the bin of its
 * total, so the stacks grow into the histogram and close in on the exact distribution drawn over them.
 */
export function DiceBoard() {
  const { t, locale } = useI18n();
  const app = useAppState();
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [notation, setNotation] = useState('3d6');
  const [speed, setSpeed] = useState<BoardSpeed>('medium');
  const [stats, setStats] = useState<BoardStats>(EMPTY);
  // What the live region says: only once things settle, so a screen reader is not talked over by every frame.
  const [announced, setAnnounced] = useState<BoardStats>(EMPTY);

  const parsed = app.parse(notation);
  const pool =
    parsed.ok && parsed.pool.entries.length > 0 && isNumericPool(parsed.pool)
      ? parsed.pool
      : undefined;
  const distribution = pool ? cachedSumDistribution(pool) : undefined;
  // The same object while the pool stays the same: a new model is a new, empty board.
  const model = distribution ? cachedBoardModel(distribution) : undefined;
  const poolName = pool ? formatPool(pool) : '';
  // Joined, so the effect below sees a change of language, not a new array every render.
  const labelText = (model?.bins ?? [])
    .map((bin) => formatBinTick(bin, locale))
    .join(LABEL_SEPARATOR);

  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<BoardEngine>(undefined);
  const rollRef = useRef<() => number>(() => 0);
  useLayoutEffect(() => {
    // Real rolls, from the source the Roll page uses (crypto.getRandomValues).
    rollRef.current = pool
      ? () => rollTotal(pool, rollPool(pool, app.random))
      : () => 0;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) return;
    const engine = new BoardEngine(canvas, host, {
      roll: () => rollRef.current(),
      onStats: (next) => {
        setStats(next);
        if (next.settled) setAnnounced(next);
      },
    });
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = undefined;
    };
  }, []);

  useEffect(() => {
    if (model)
      engineRef.current?.setModel(
        model,
        labelText.split(LABEL_SEPARATOR),
        t('board.empty'),
      );
  }, [model, labelText, t]);
  useEffect(() => engineRef.current?.setSpeed(speed), [speed]);
  useEffect(
    () => engineRef.current?.setReducedMotion(reducedMotion),
    [reducedMotion],
  );

  const counts = model
    ? model.bins.map((_, index) => stats.counts[index] ?? 0)
    : [];
  const distance = model
    ? totalVariation(counts, model.probabilities)
    : Number.NaN;
  const last = stats.last;
  const lastBin =
    model && last !== undefined
      ? model.bins.find((bin) => last >= bin.from && last <= bin.to)
      : undefined;
  const percent = (value: number) =>
    Number.isNaN(value) ? '–' : formatPercent(value, locale);

  return (
    <div className="space-y-4" data-testid="dice-board">
      <p
        className="rounded-lg border border-dashed border-control-border px-3 py-2 text-sm font-semibold"
        data-testid="board-not-saved"
      >
        {t('board.notSaved')}
      </p>
      <Card title={t('board.title')} headingLevel={3}>
        <p className="mb-3 text-sm">{t('board.text')}</p>
        <div className="space-y-3">
          <PoolBuilder
            notation={notation}
            onChange={(next) => setNotation(next)}
            testId="board-builder"
          />
          {parsed.ok && !isNumericPool(parsed.pool) && (
            <p className="text-sm text-danger">
              {t('calculator.symbolsNoSum')}
            </p>
          )}
          <Segmented
            label={t('learn.speed')}
            options={SPEEDS.map((value) => ({
              value,
              label: t(`learn.speeds.${value}`),
            }))}
            value={speed}
            onChange={setSpeed}
            testId="board-speed"
          />
          {reducedMotion && (
            <p
              className="text-sm text-muted-foreground"
              data-testid="board-still"
            >
              {t('board.reducedMotion')}
            </p>
          )}
        </div>
      </Card>

      <section
        className="rounded-xl border border-border bg-card p-3 sm:p-5"
        aria-labelledby="board-heading"
        data-testid="board-stage"
      >
        <h3 id="board-heading" className="sr-only">
          {t('board.chart', { pool: poolName })}
        </h3>
        <div
          className="mb-3 flex flex-wrap items-center gap-2"
          role="group"
          aria-label={t('board.dropGroup')}
        >
          <span className="eyebrow mr-1 hidden sm:inline" aria-hidden="true">
            {t('board.drop')}
          </span>
          {DROPS.map((count) => (
            <button
              key={count}
              type="button"
              className={`${count === 1 ? `${primaryButton} roll-button` : secondaryButton} min-w-12 tabular`}
              disabled={!model}
              onClick={() => engineRef.current?.drop(count)}
              aria-label={
                count === 1
                  ? t('board.dropOne')
                  : t('board.dropMany', {
                      count: formatNumber(count, locale),
                    })
              }
              data-testid={`board-drop-${count}`}
            >
              {formatNumber(count, locale)}
            </button>
          ))}
          <button
            type="button"
            className={`${secondaryButton} ml-auto`}
            onClick={() => engineRef.current?.reset()}
            data-testid="board-reset"
          >
            {t('learn.reset')}
          </button>
        </div>

        <ChartFrame
          title={t('board.chart', { pool: poolName })}
          description={t('board.chartDescription')}
          legend={
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <li className="flex items-center gap-1.5">
                <span
                  className="inline-block h-3 w-3 rounded-full"
                  style={{ background: 'var(--accent)' }}
                  aria-hidden="true"
                />
                {t('board.rolled')}
              </li>
              <li className="flex items-center gap-1.5">
                <span
                  className="inline-block h-0.5 w-4"
                  style={{ background: 'var(--chart-expected)' }}
                  aria-hidden="true"
                />
                {t('board.exactCurve')}
              </li>
            </ul>
          }
          table={
            model && (
              <DataTable
                caption={t('board.chart', { pool: poolName })}
                columns={[
                  t('chart.value'),
                  t('board.rolled'),
                  t('learn.relative'),
                  t('learn.exact'),
                ]}
                rows={model.bins.map((bin, index) => [
                  formatBin(bin, locale),
                  formatNumber(counts[index], locale),
                  stats.rolls
                    ? formatPercent(counts[index] / stats.rolls, locale)
                    : '–',
                  formatPercent(model.probabilities[index], locale),
                ])}
              />
            )
          }
          testId="board-chart"
        >
          <div ref={hostRef} className="w-full">
            <canvas
              ref={canvasRef}
              className="block w-full touch-pan-y select-none"
              aria-hidden="true"
              data-testid="board-canvas"
            />
          </div>
        </ChartFrame>
        {model && model.bins.some((bin) => bin.from !== bin.to) && (
          <p className="mt-2 text-xs text-muted-foreground">
            {t('board.binned', { pool: poolName })}
          </p>
        )}

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Figure
            label={t('learn.rolls')}
            value={formatNumber(stats.rolls, locale)}
            infoTitle={t('learn.rolls')}
            info={
              <p>
                {t('explain.boardRolls', {
                  pool: poolName,
                  source: app.random.name,
                })}
              </p>
            }
            testId="board-rolls"
          />
          <Figure
            label={t('learn.deviation')}
            value={percent(distance)}
            infoTitle={t('learn.deviation')}
            info={
              <>
                <p>{t('explain.boardDistance')}</p>
                <Formula>{'d = ½ · Σ | countᵢ / n − P(bin i) |'}</Formula>
                <Inputs
                  rows={[
                    ['n', formatNumber(stats.rolls, locale)],
                    [
                      t('board.bins'),
                      formatNumber(model?.bins.length ?? 0, locale),
                    ],
                    ['d', percent(distance)],
                  ]}
                />
              </>
            }
            testId="board-distance"
          />
          <Figure
            label={t('board.last')}
            value={
              stats.last === undefined ? '–' : formatNumber(stats.last, locale)
            }
            infoTitle={t('board.last')}
            info={
              <>
                <p>{t('explain.boardLast')}</p>
                {lastBin && (
                  <Inputs
                    rows={[[t('board.bin'), formatBin(lastBin, locale)]]}
                  />
                )}
              </>
            }
            testId="board-last"
          />
        </div>
        <p
          className="mt-3 text-sm text-muted-foreground"
          aria-live="polite"
          data-testid="board-summary"
        >
          {summaryText(announced)}
        </p>
      </section>
    </div>
  );

  function summaryText(at: BoardStats): string {
    if (!model || at.rolls === 0) return t('board.summaryEmpty');
    const atCounts = model.bins.map((_, index) => at.counts[index] ?? 0);
    const top = atCounts.reduce(
      (best, count, index) => (count > atCounts[best] ? index : best),
      0,
    );
    return t('board.summary', {
      rolls: formatNumber(at.rolls, locale),
      pool: poolName,
      bin: formatBin(model.bins[top], locale),
      share: formatPercent(atCounts[top] / at.rolls, locale),
      exact: formatPercent(model.probabilities[top], locale),
      distance: percent(totalVariation(atCounts, model.probabilities)),
    });
  }
}

'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { BarChart } from '@/components/charts/BarChart';
import { LineChart } from '@/components/charts/LineChart';
import { isNumericPool, type Pool } from '@/engine/dice';
import {
  numericSumDistribution,
  type Distribution,
} from '@/engine/distribution';
import { seededSource, type RandomSource } from '@/engine/random';
import { deviation, emptyTally, simulate, type Tally } from '@/engine/simulate';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatPercent } from '@/lib/format';
import { useAppState } from '@/state/AppState';

import { PoolBuilder } from '../roll/PoolBuilder';
import { Card } from '../ui/Card';
import { input, primaryButton, secondaryButton } from '../ui/classes';
import { Figure, Formula, Inputs } from '../ui/Info';
import { Segmented } from '../ui/Segmented';

const SPEEDS = { slow: 1, medium: 10, fast: 100 } as const;
type Speed = keyof typeof SPEEDS;
const LIMITS = ['100', '1000', '10000'] as const;

interface Run {
  readonly pool: Pool;
  readonly distribution: Distribution;
  readonly source: RandomSource;
  readonly tally: Tally;
  readonly history: readonly { x: number; y: number }[];
}

function startRun(pool: Pool, seed: number): Run {
  const distribution = numericSumDistribution(pool);
  return {
    pool,
    distribution,
    source: seededSource(seed),
    tally: emptyTally(distribution),
    history: [],
  };
}

/** Simulates up to 10 000 rolls with a seeded source and shows the relative frequencies closing in on the exact ones. */
export function LawOfLargeNumbers() {
  const { t, locale } = useI18n();
  const app = useAppState();
  const [notation, setNotation] = useState('2d6');
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1_000_000));
  const [speed, setSpeed] = useState<Speed>('medium');
  const [limit, setLimit] = useState<(typeof LIMITS)[number]>('1000');
  const [run, setRun] = useState<Run>();
  const [running, setRunning] = useState(false);
  const runRef = useRef(run);
  useLayoutEffect(() => {
    runRef.current = run;
  });
  const parsed = app.parse(notation);
  const usable =
    parsed.ok && parsed.pool.entries.length > 0 && isNumericPool(parsed.pool);
  const max = Number(limit);

  useEffect(() => {
    if (!running) return;
    let frame = 0;
    const step = () => {
      const current = runRef.current;
      if (!current) return;
      const steps = Math.min(SPEEDS[speed], max - current.tally.rolls);
      if (steps <= 0) {
        setRunning(false);
        return;
      }
      const tally = simulate(
        current.tally,
        current.pool,
        current.distribution,
        current.source,
        steps,
      );
      const next = {
        ...current,
        tally,
        history: [
          ...current.history,
          { x: tally.rolls, y: deviation(tally, current.distribution) },
        ],
      };
      runRef.current = next;
      setRun(next);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [running, speed, max]);

  const start = () => {
    if (!usable || !parsed.ok) return;
    if (!run || run.tally.rolls >= max) setRun(startRun(parsed.pool, seed));
    setRunning(true);
  };
  const reset = () => {
    setRunning(false);
    setRun(undefined);
  };

  const tally = run?.tally;
  const distribution = run?.distribution;
  const currentDeviation =
    tally && distribution ? deviation(tally, distribution) : undefined;

  return (
    <div className="space-y-4" data-testid="lln">
      <p
        className="rounded-xl border border-dashed border-control-border px-3 py-2 text-sm font-semibold"
        data-testid="simulated-label"
      >
        {t('learn.simulated')}
      </p>
      <Card title={t('learn.setup')} headingLevel={3}>
        <div className="space-y-3">
          <PoolBuilder
            notation={notation}
            onChange={(next) => {
              setNotation(next);
              reset();
            }}
            testId="lln-builder"
          />
          {parsed.ok && !isNumericPool(parsed.pool) && (
            <p className="text-sm text-danger">
              {t('calculator.symbolsNoSum')}
            </p>
          )}
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm font-semibold">
              {t('learn.seed')}
              <input
                type="number"
                className={`${input} mt-1 w-36`}
                value={seed}
                onChange={(event) => {
                  setSeed(
                    Math.abs(Math.round(Number(event.target.value))) || 0,
                  );
                  reset();
                }}
                data-testid="lln-seed"
              />
            </label>
            <label className="text-sm font-semibold">
              {t('learn.limit')}
              <select
                className={`${input} mt-1 w-32`}
                value={limit}
                onChange={(event) =>
                  setLimit(event.target.value as (typeof LIMITS)[number])
                }
                data-testid="lln-limit"
              >
                {LIMITS.map((value) => (
                  <option key={value} value={value}>
                    {formatNumber(Number(value), locale)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <Segmented
            label={t('learn.speed')}
            options={(Object.keys(SPEEDS) as Speed[]).map((value) => ({
              value,
              label: t(`learn.speeds.${value}`),
            }))}
            value={speed}
            onChange={setSpeed}
          />
          <div className="flex flex-wrap gap-2">
            {running ? (
              <button
                type="button"
                className={primaryButton}
                onClick={() => setRunning(false)}
                data-testid="lln-pause"
              >
                {t('learn.pause')}
              </button>
            ) : (
              <button
                type="button"
                className={primaryButton}
                onClick={start}
                disabled={!usable}
                data-testid="lln-start"
              >
                {run && run.tally.rolls < max
                  ? t('learn.resume')
                  : t('learn.start')}
              </button>
            )}
            <button
              type="button"
              className={secondaryButton}
              onClick={reset}
              data-testid="lln-reset"
            >
              {t('learn.reset')}
            </button>
            <button
              type="button"
              className={secondaryButton}
              onClick={() => {
                setSeed(Math.floor(Math.random() * 1_000_000));
                reset();
              }}
            >
              {t('learn.newSeed')}
            </button>
          </div>
        </div>
      </Card>
      {tally && distribution && (
        <Card
          title={t('learn.progress', {
            rolls: formatNumber(tally.rolls, locale),
            max: formatNumber(max, locale),
          })}
          headingLevel={3}
          testId="lln-results"
        >
          <div className="mb-4 grid grid-cols-2 gap-3">
            <Figure
              label={t('learn.rolls')}
              value={formatNumber(tally.rolls, locale)}
              infoTitle={t('learn.rolls')}
              info={<p>{t('explain.simulatedRolls', { seed })}</p>}
              testId="lln-rolls"
            />
            <Figure
              label={t('learn.deviation')}
              value={
                currentDeviation === undefined
                  ? '–'
                  : formatPercent(currentDeviation, locale)
              }
              infoTitle={t('learn.deviation')}
              info={
                <>
                  <p>{t('explain.tvd')}</p>
                  <Formula>{'d = ½ · Σ | countₓ / n − P(X = x) |'}</Formula>
                  <Inputs
                    rows={[
                      ['n', String(tally.rolls)],
                      [
                        'd',
                        currentDeviation === undefined
                          ? '–'
                          : formatPercent(currentDeviation, locale),
                      ],
                    ]}
                  />
                </>
              }
            />
          </div>
          <BarChart
            title={t('learn.frequencies')}
            description={t('learn.frequenciesDescription')}
            bars={distribution.probabilities.map((probability, index) => ({
              label: String(distribution.min + index),
              value: tally.rolls ? tally.counts[index] / tally.rolls : 0,
              expected: probability,
            }))}
            valueName={t('learn.relative')}
            expectedName={t('learn.exact')}
            formatValue={(value) => formatPercent(value, locale)}
            testId="lln-bars"
          />
          <div className="mt-4">
            <LineChart
              title={t('learn.deviationChart')}
              description={t('learn.deviationDescription')}
              series={[{ name: t('learn.deviation'), points: run.history }]}
              xName={t('learn.rolls')}
              formatY={(value) => formatPercent(value, locale)}
              formatX={(value) => formatNumber(value, locale)}
              showMarkers={false}
              testId="lln-line"
            />
          </div>
        </Card>
      )}
    </div>
  );
}

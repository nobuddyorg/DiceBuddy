'use client';

import { useId, useMemo } from 'react';

import { BarChart } from '@/components/charts/BarChart';
import { binProbability, binsFor } from '@/engine/bins';
import { probabilityAtLeast, probabilityEqual } from '@/engine/distribution';
import { binomial, expectedTries, MAX_TRIES, triesFor } from '@/engine/tries';
import { useI18n } from '@/i18n/useI18n';
import {
  formatBin,
  formatBinTick,
  formatNumber,
  formatPercent,
} from '@/lib/format';

import { Card } from '../ui/Card';
import { input } from '../ui/classes';
import { Figure, Formula } from '../ui/Info';
import { LabBadge } from './LabBadge';
import { NumberField } from '../ui/NumberField';

/** The target chances the rolls needed are given for. */
const TARGETS = [0.5, 0.9, 0.99] as const;

export const MAX_HITS = 10_000;

/** Odds lab, Until it works: k hits in n rolls (binomial), and the rolls k hits take (negative binomial). */
export function SeveralHits({
  p,
  rolls,
  hits,
  onHits,
  inputs,
}: {
  /** The exact chance of a hit on one roll. */
  p: number;
  rolls: number;
  hits: number;
  onHits: (hits: number) => void;
  /** What went in: the pool, the success and p, for every explanation. */
  inputs: (extra?: (readonly [string, string])[]) => React.ReactNode;
}) {
  const { t, locale, tCount } = useI18n();
  const hitsId = useId();
  const distribution = useMemo(() => binomial(rolls, p), [rolls, p]);
  const atLeast = probabilityAtLeast(distribution, hits);
  const exactly = probabilityEqual(distribution, hits);
  const bars = useMemo(
    () =>
      binsFor(distribution).map((bin) => ({
        bin,
        probability: binProbability(distribution, bin),
        // The part of a range of hit counts that has at least `hits`.
        wanted: binProbability(distribution, {
          from: Math.max(bin.from, hits),
          to: bin.to,
        }),
      })),
    [distribution, hits],
  );
  // Up to a million terms each for a rare hit: worked out once per chance and hit count, not on every render.
  const needed = useMemo(
    () => TARGETS.map((target) => triesFor(p, hits, target)),
    [p, hits],
  );
  const nk = (extra: (readonly [string, string])[] = []) =>
    inputs([
      ['n', formatNumber(rolls, locale)],
      ['k', formatNumber(hits, locale)],
      ...extra,
    ]);
  const triesText = (tries: number) =>
    Number.isFinite(tries)
      ? formatNumber(tries, locale)
      : t('oddsLab.tries.more', { max: MAX_TRIES });

  return (
    <Card
      title={tCount('oddsLab.tries.title', rolls)}
      headingLevel={3}
      testId="oddslab-tries"
      actions={<LabBadge />}
    >
      <label htmlFor={hitsId} className="text-sm font-semibold">
        {t('oddsLab.tries.hits')}
      </label>
      <NumberField
        id={hitsId}
        min={1}
        max={MAX_HITS}
        className={`${input} mt-1 block w-28`}
        value={hits}
        onChange={onHits}
        data-testid="oddslab-tries-hits"
      />
      <div className="@container/lab mt-4">
        <div className="grid grid-cols-2 gap-4 @lg/lab:grid-cols-4">
          <Figure
            label={tCount('oddsLab.tries.atLeast', hits)}
            value={formatPercent(atLeast, locale)}
            infoTitle={tCount('oddsLab.tries.atLeast', hits)}
            testId="oddslab-tries-at-least"
            info={
              <>
                <p>{t('explain.triesAtLeast')}</p>
                <Formula>
                  {'P(K ≥ k) = Σⱼ₌ₖⁿ C(n, j) · pʲ · (1 − p)ⁿ⁻ʲ'}
                </Formula>
                {nk([[t('explain.result'), formatPercent(atLeast, locale)]])}
              </>
            }
          />
          <Figure
            label={tCount('oddsLab.tries.exactly', hits)}
            value={formatPercent(exactly, locale)}
            infoTitle={tCount('oddsLab.tries.exactly', hits)}
            testId="oddslab-tries-exactly"
            info={
              <>
                <p>{t('explain.triesExactly')}</p>
                <Formula>{'P(K = k) = C(n, k) · pᵏ · (1 − p)ⁿ⁻ᵏ'}</Formula>
                {nk([[t('explain.result'), formatPercent(exactly, locale)]])}
              </>
            }
          />
          <Figure
            label={t('oddsLab.tries.expectedHits')}
            value={formatNumber(rolls * p, locale)}
            infoTitle={t('oddsLab.tries.expectedHits')}
            testId="oddslab-tries-expected-hits"
            info={
              <>
                <p>{t('explain.triesHits')}</p>
                <Formula>{'E[K] = n · p'}</Formula>
                {nk()}
              </>
            }
          />
          <Figure
            label={tCount('oddsLab.tries.expectedRolls', hits)}
            value={formatNumber(expectedTries(p, hits), locale, 1)}
            infoTitle={tCount('oddsLab.tries.expectedRolls', hits)}
            testId="oddslab-tries-expected-rolls"
            info={
              <>
                <p>{t('explain.triesRolls')}</p>
                <Formula>{'E[N] = k / p'}</Formula>
                {nk()}
              </>
            }
          />
          {TARGETS.map((target, index) => {
            const label = tCount('oddsLab.tries.forChance', hits, {
              chance: formatPercent(target, locale),
            });
            const tries = needed[index];
            return (
              <Figure
                key={target}
                label={label}
                value={triesText(tries)}
                infoTitle={label}
                testId={`oddslab-tries-for-${Math.round(target * 100)}`}
                info={
                  <>
                    <p>{t('explain.triesFor')}</p>
                    <Formula>
                      {
                        'n = min { n : Σₘ₌ₖⁿ C(m − 1, k − 1) · pᵏ · (1 − p)ᵐ⁻ᵏ ≥ target }'
                      }
                    </Formula>
                    {inputs([
                      ['k', formatNumber(hits, locale)],
                      [t('until.target'), formatPercent(target, locale)],
                      [t('explain.result'), triesText(tries)],
                    ])}
                  </>
                }
              />
            );
          })}
        </div>
      </div>
      <div className="mt-4">
        <BarChart
          title={tCount('oddsLab.tries.chart', rolls)}
          description={t('oddsLab.tries.chartDescription')}
          bars={bars.map((bar) => ({
            label: formatBin(bar.bin, locale),
            tick: formatBinTick(bar.bin, locale),
            value: bar.probability,
            highlighted: bar.bin.from >= hits,
            highlightedPart: bar.wanted,
          }))}
          valueName={t('calculator.probability')}
          formatValue={(value) => formatPercent(value, locale)}
          testId="oddslab-tries-chart"
        />
      </div>
    </Card>
  );
}

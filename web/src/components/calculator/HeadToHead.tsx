'use client';

import { useMemo, useState } from 'react';

import { BarChart } from '@/components/charts/BarChart';
import type { Pool } from '@/engine/dice';
import { formatPool } from '@/engine/notation';
import { headToHead, marginBars } from '@/engine/versus';
import { useI18n } from '@/i18n/useI18n';
import {
  formatBin,
  formatBinTick,
  formatNumber,
  formatPercent,
  formatSigned,
} from '@/lib/format';
import { cachedSumDistribution } from '@/state/rolls';

import { Card } from '../ui/Card';
import { Figure, Formula, Inputs } from '../ui/Info';
import { Segmented } from '../ui/Segmented';
import { LabBadge } from './LabBadge';

export interface Contender {
  /** The pool's place among the Calculator's pools: 0 for A. */
  readonly index: number;
  readonly pool: Pool;
}

const letter = (index: number) => String.fromCharCode(65 + index);

/** Odds lab: two of the Calculator's pools rolled against each other, who wins and by how much, counted exactly. */
export function HeadToHead({
  contenders,
}: {
  contenders: readonly Contender[];
}) {
  const { t } = useI18n();
  const pairs = contenders.flatMap((first, i) =>
    contenders.slice(i + 1).map((second) => [first, second] as const),
  );
  const [chosen, setChosen] = useState('0');
  if (pairs.length === 0) return null;
  const pairIndex = Math.min(Number(chosen), pairs.length - 1);
  const [a, b] = pairs[pairIndex];
  return (
    <Card
      title={t('oddsLab.versus.title')}
      headingLevel={3}
      testId="oddslab-versus"
      actions={<LabBadge />}
    >
      {pairs.length > 1 && (
        <div className="mb-4">
          <Segmented
            label={t('oddsLab.versus.pair')}
            options={pairs.map(([x, y], index) => ({
              value: String(index),
              label: t('oddsLab.versus.pairOption', {
                a: letter(x.index),
                b: letter(y.index),
              }),
            }))}
            value={String(pairIndex)}
            onChange={setChosen}
            testId="oddslab-versus-pair"
          />
        </div>
      )}
      <Matchup a={a} b={b} />
    </Card>
  );
}

function Matchup({ a, b }: { a: Contender; b: Contender }) {
  const { t, locale } = useI18n();
  const left = cachedSumDistribution(a.pool);
  const right = cachedSumDistribution(b.pool);
  const result = useMemo(
    () => (left && right ? headToHead(left, right) : undefined),
    [left, right],
  );
  const bars = useMemo(
    () => (left && right ? marginBars(left, right) : undefined),
    [left, right],
  );
  const nameA = t('calculator.poolLabel', { letter: letter(a.index) });
  const nameB = t('calculator.poolLabel', { letter: letter(b.index) });
  if (!result || !bars)
    return <p className="text-sm text-danger">{t('oddsLab.versus.symbols')}</p>;
  const notationA = formatPool(a.pool);
  const notationB = formatPool(b.pool);
  const inputs = (rows: (readonly [string, string])[] = []) => (
    <Inputs rows={[[nameA, notationA], [nameB, notationB], ...rows]} />
  );
  return (
    <div className="@container/lab space-y-4">
      <p className="text-sm text-muted-foreground">
        {t('oddsLab.versus.matchup', { a: notationA, b: notationB })}
      </p>
      <div className="grid grid-cols-2 gap-4 @lg/lab:grid-cols-4">
        <Figure
          label={t('oddsLab.versus.win', { pool: nameA })}
          value={formatPercent(result.win, locale)}
          infoTitle={t('oddsLab.versus.win', { pool: nameA })}
          testId="oddslab-versus-win"
          info={
            <>
              <p>{t('explain.versusWin')}</p>
              <Formula>{'P(A > B) = Σₐ P(A = a) · P(B < a)'}</Formula>
              {inputs([
                [t('explain.result'), formatPercent(result.win, locale)],
              ])}
            </>
          }
        />
        <Figure
          label={t('oddsLab.versus.tie')}
          value={formatPercent(result.tie, locale)}
          infoTitle={t('oddsLab.versus.tie')}
          testId="oddslab-versus-tie"
          info={
            <>
              <p>{t('explain.versusTie')}</p>
              <Formula>{'P(A = B) = Σₓ P(A = x) · P(B = x)'}</Formula>
              {inputs([
                [t('explain.result'), formatPercent(result.tie, locale)],
              ])}
            </>
          }
        />
        <Figure
          label={t('oddsLab.versus.win', { pool: nameB })}
          value={formatPercent(result.loss, locale)}
          infoTitle={t('oddsLab.versus.win', { pool: nameB })}
          testId="oddslab-versus-loss"
          info={
            <>
              <p>{t('explain.versusLoss')}</p>
              <Formula>{'P(A < B) = Σₐ P(A = a) · P(B > a)'}</Formula>
              {inputs([
                [t('explain.result'), formatPercent(result.loss, locale)],
              ])}
            </>
          }
        />
        <Figure
          label={t('oddsLab.versus.margin')}
          value={formatSigned(result.mean, locale)}
          infoTitle={t('oddsLab.versus.marginTitle', { a: nameA, b: nameB })}
          testId="oddslab-versus-margin"
          info={
            <>
              <p>{t('explain.versusMargin')}</p>
              <Formula>
                {'E[A − B] = E[A] − E[B],  σ = √(Var A + Var B)'}
              </Formula>
              {inputs([
                [t('oddsLab.versus.margin'), formatSigned(result.mean, locale)],
                [
                  t('oddsLab.versus.spread'),
                  formatNumber(result.standardDeviation, locale),
                ],
              ])}
            </>
          }
        />
      </div>
      <BarChart
        title={t('oddsLab.versus.chart', { a: notationA, b: notationB })}
        description={t('oddsLab.versus.chartDescription', { a: notationA })}
        bars={bars.map((bar) => ({
          label: formatBin(bar.bin, locale),
          tick: formatBinTick(bar.bin, locale),
          value: bar.probability,
          highlighted: bar.win > 0 && bar.win >= bar.probability,
          highlightedPart: bar.win,
        }))}
        valueName={t('calculator.probability')}
        formatValue={(value) => formatPercent(value, locale)}
        testId="oddslab-versus-chart"
      />
    </div>
  );
}

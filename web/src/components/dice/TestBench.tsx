'use client';

import { useId, useState } from 'react';

import { BarChart } from '@/components/charts/BarChart';
import {
  goodnessOfFit,
  minimumRolls,
  power,
  requiredRolls,
  verdict,
  DETECTABLE_FACTOR,
  SIGNIFICANCE,
  TARGET_POWER,
  type GoodnessOfFit,
} from '@/engine/chiSquare';
import { standardDie, type Die } from '@/engine/dice';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatPercent } from '@/lib/format';
import { namedDie, useAppState } from '@/state/AppState';
import { dieOutcomes } from '@/state/evaluation';
import { useAllRolls } from '@/state/useAllRolls';
import type { RollRecord, SessionRecord } from '@/storage/schema';

import { Card } from '../ui/Card';
import { chipButton, dangerButton, input, label } from '../ui/classes';
import { Figure, Formula, Inputs } from '../ui/Info';

const BENCH_SIDES = [4, 6, 8, 10, 12, 20];

/** The face counts a fairness test runs on: for a named die every manual result anywhere, for a standard die its bench run. */
export function benchCounts(
  die: Die,
  rolls: readonly RollRecord[],
  sessions: readonly SessionRecord[],
): number[] {
  const named = die.name !== undefined;
  const bench = sessions.find(
    (s) => s.kind === 'bench' && s.benchDieId === die.id,
  );
  const relevant = named
    ? rolls
    : rolls.filter((roll) => roll.sessionId === bench?.id);
  const counts = new Array<number>(die.faces.length).fill(0);
  for (const { outcome } of dieOutcomes(relevant, die.id, 'manual'))
    counts[outcome.faceIndex]++;
  return counts;
}

/** Is my die loaded? Tap results, see how many rolls a reliable answer needs, and the chi-square verdict. */
export function TestBench() {
  const { t, locale } = useI18n();
  const app = useAppState();
  const { rolls } = useAllRolls();
  const selectId = useId();
  const [choice, setChoice] = useState('d6');
  const named = app.namedDice.find((die) => die.id === choice);
  const die: Die = named
    ? namedDie(named)
    : standardDie(Number(choice.slice(1)) || 6);
  const counts = benchCounts(die, rolls, app.sessions);
  const fit = goodnessOfFit(counts);
  const needed = requiredRolls(die.faces.length);
  const result = verdict(fit);

  return (
    <div className="space-y-4" data-testid="test-bench">
      <Card title={t('bench.pick')} headingLevel={3}>
        <label htmlFor={selectId} className={label}>
          {t('bench.die')}
        </label>
        <select
          id={selectId}
          className={`${input} mt-1`}
          value={choice}
          onChange={(event) => setChoice(event.target.value)}
          data-testid="bench-die"
        >
          {BENCH_SIDES.map((sides) => (
            <option key={sides} value={`d${sides}`}>
              d{sides}
            </option>
          ))}
          {app.namedDice.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <p className="mt-2 text-sm text-muted-foreground">
          {named ? t('bench.namedKeeps') : t('bench.standardRun')}
        </p>
      </Card>

      <Card title={t('bench.plan')} headingLevel={3}>
        <Figure
          label={t('bench.required')}
          value={formatNumber(needed, locale)}
          infoTitle={t('bench.required')}
          testId="bench-required"
          info={
            <>
              <p>
                {t('explain.power', {
                  factor: formatNumber(DETECTABLE_FACTOR, locale),
                })}
              </p>
              <Formula>
                {
                  'w² = Σ (p₁ᵢ − p₀ᵢ)² / p₀ᵢ;  λ = n · w²;  power = P(χ²ₖ₋₁(λ) > χ²crit)'
                }
              </Formula>
              <Inputs
                rows={[
                  [t('bench.faces'), String(die.faces.length)],
                  ['α', formatPercent(SIGNIFICANCE, locale)],
                  [t('bench.power'), formatPercent(TARGET_POWER, locale)],
                  ['n', String(needed)],
                ]}
              />
            </>
          }
        />
        <div className="mt-3">
          <div className="flex justify-between text-sm">
            <span>{t('bench.progress', { rolls: fit.rolls, needed })}</span>
            <span className="tabular">
              {formatPercent(Math.min(1, fit.rolls / needed), locale)}
            </span>
          </div>
          <progress
            className="mt-1 h-3 w-full accent-[var(--accent)]"
            max={needed}
            value={Math.min(needed, fit.rolls)}
            aria-label={t('bench.progressLabel')}
          />
          <p className="mt-1 text-sm text-muted-foreground">
            {t('bench.currentPower', {
              power: formatPercent(power(fit.rolls, die.faces.length), locale),
            })}
          </p>
        </div>
      </Card>

      <Card title={t('bench.tap')} headingLevel={3}>
        <div
          className="grid grid-cols-4 gap-2 sm:grid-cols-6"
          role="group"
          aria-label={t('bench.tap')}
        >
          {die.faces.map((face, index) => (
            <button
              key={index}
              type="button"
              className={`${chipButton} min-h-14 text-lg`}
              onClick={() => void app.addBenchRoll(die, index)}
              data-testid={`bench-face-${String(face)}`}
            >
              {String(face)}
            </button>
          ))}
        </div>
        {!named && fit.rolls > 0 && (
          <button
            type="button"
            className={`${dangerButton} mt-3`}
            onClick={() => void app.resetBench(die.id)}
            data-testid="bench-reset"
          >
            {t('bench.reset')}
          </button>
        )}
      </Card>

      <Card title={t('bench.result')} headingLevel={3} testId="bench-result">
        <Verdict die={die} fit={fit} result={result} />
        {fit.rolls > 0 && (
          <div className="mt-4">
            <BarChart
              title={t('bench.chart', { die: die.name ?? die.id })}
              description={t('dice.frequenciesDescription')}
              bars={die.faces.map((face, index) => ({
                label: String(face),
                value: counts[index],
                expected: fit.expected[index],
                highlighted:
                  result.kind === 'suspicious' && index === result.face,
              }))}
              valueName={t('session.rolled')}
              expectedName={t('session.expected')}
              formatValue={(value) => formatNumber(value, locale, 1)}
            />
          </div>
        )}
      </Card>
      <CompareDice rolls={rolls} />
    </div>
  );
}

function Verdict({
  die,
  fit,
  result,
}: {
  die: Die;
  fit: GoodnessOfFit;
  result: ReturnType<typeof verdict>;
}) {
  const { t, locale } = useI18n();
  const face = String(die.faces[fit.mostDeviating]);
  const sentence =
    result.kind === 'notEnough'
      ? t('bench.notEnough', { needed: result.needed })
      : result.kind === 'fair'
        ? t('bench.fair', { p: formatNumber(fit.pValue, locale, 3) })
        : t(result.direction === 'often' ? 'bench.often' : 'bench.rarely', {
            face: String(die.faces[result.face]),
            p: formatNumber(fit.pValue, locale, 3),
          });
  return (
    <div className="space-y-3">
      <p className="text-lg font-bold" data-testid="bench-verdict">
        {sentence}
      </p>
      {fit.rolls > 0 && (
        <div className="grid grid-cols-2 gap-3">
          <Figure
            label={t('bench.pValue')}
            value={formatNumber(fit.pValue, locale, 4)}
            infoTitle={t('bench.pValue')}
            testId="bench-p"
            info={
              <>
                <p>{t('explain.chiSquare')}</p>
                <Formula>
                  {'χ² = Σ (Oᵢ − Eᵢ)² / Eᵢ;  p = P(χ²ₖ₋₁ ≥ χ²)'}
                </Formula>
                <Inputs
                  rows={[
                    ['n', String(fit.rolls)],
                    ['χ²', formatNumber(fit.statistic, locale, 3)],
                    [t('bench.df'), String(fit.degreesOfFreedom)],
                    ['p', formatNumber(fit.pValue, locale, 4)],
                    [
                      t('bench.minimum'),
                      String(minimumRolls(die.faces.length)),
                    ],
                  ]}
                />
              </>
            }
          />
          <Figure
            label={t('bench.deviating', { face })}
            value={`${fit.residuals[fit.mostDeviating] >= 0 ? '+' : '−'}${formatNumber(Math.abs(fit.residuals[fit.mostDeviating]), locale, 2)} σ`}
            infoTitle={t('bench.deviatingTitle')}
            info={
              <>
                <p>{t('explain.residual')}</p>
                <Formula>{'rᵢ = (Oᵢ − Eᵢ) / √(Eᵢ · (1 − pᵢ))'}</Formula>
                <Inputs
                  rows={die.faces.map(
                    (f, i) =>
                      [
                        String(f),
                        `${formatNumber(fit.residuals[i], locale, 2)} σ`,
                      ] as const,
                  )}
                />
              </>
            }
          />
        </div>
      )}
    </div>
  );
}

function CompareDice({ rolls }: { rolls: readonly RollRecord[] }) {
  const { t, locale } = useI18n();
  const app = useAppState();
  const rows = app.namedDice
    .map((record) => {
      const die = namedDie(record);
      const fit = goodnessOfFit(benchCounts(die, rolls, app.sessions));
      return { record, fit, result: verdict(fit) };
    })
    .filter((row) => row.fit.rolls > 0);
  if (rows.length < 2) return null;
  const tested = rows.filter((row) => row.result.kind !== 'notEnough');
  const fairest =
    tested.length > 0
      ? tested.reduce((a, b) => (b.fit.pValue > a.fit.pValue ? b : a))
      : undefined;
  return (
    <Card title={t('bench.compare')} headingLevel={3} testId="bench-compare">
      <table className="w-full text-sm tabular">
        <thead>
          <tr className="text-left">
            <th scope="col">{t('bench.die')}</th>
            <th scope="col">n</th>
            <th scope="col">p</th>
            <th scope="col">{t('bench.verdict')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.record.id} className="border-t border-border">
              <th scope="row" className="py-1 text-left">
                {row.record.name}
                {row === fairest && (
                  <span className="ml-1 rounded bg-accent px-1 text-xs text-accent-foreground">
                    {t('bench.fairest')}
                  </span>
                )}
              </th>
              <td>{row.fit.rolls}</td>
              <td>{formatNumber(row.fit.pValue, locale, 3)}</td>
              <td>{t(`bench.short.${row.result.kind}`)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">
        {t('bench.compareNote')}
      </p>
    </Card>
  );
}

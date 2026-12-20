'use client';

import { useState } from 'react';

import { BarChart } from '@/components/charts/BarChart';
import { formatPool } from '@/engine/notation';
import { CopyLinkButton } from '@/components/palette/CopyLinkButton';
import { calculatorUrl, copyLink } from '@/components/palette/links';
import { usePageShortcut } from '@/components/palette/usePowerTools';
import { useI18n } from '@/i18n/useI18n';
import type { CalculatorLink } from '@/lib/deepLink';
import {
  formatBin,
  formatBinTick,
  formatNumber,
  formatPercent,
} from '@/lib/format';
import { useAppState } from '@/state/AppState';
import { answer, chartBars, type Question } from '@/state/calculator';

import { PoolBuilder } from '../roll/PoolBuilder';
import { Card } from '../ui/Card';
import { quietButton, secondaryButton } from '../ui/classes';
import { Figure, Formula, Inputs } from '../ui/Info';
import { Fingerprint } from './Fingerprint';
import { HeadToHead } from './HeadToHead';
import { QuestionEditor, useQuestionText } from './QuestionEditor';
import { ChancesWide } from './wide/ChancesWide';
import { useWideCalculator } from './wide/layout';

const MAX_POOLS = 3;

/** Chances without rolling: a question, one to three pools, the answer for each with its distribution. */
export function Chances({ initial }: { initial?: CalculatorLink } = {}) {
  const { t, locale } = useI18n();
  const app = useAppState();
  const questionText = useQuestionText();
  const [notations, setNotations] = useState<string[]>(() =>
    initial?.dice.length ? [...initial.dice] : ['3d6'],
  );
  const [question, setQuestion] = useState<Question>(
    () =>
      initial?.question ?? {
        kind: 'sum',
        comparison: 'atLeast',
        value: 15,
      },
  );
  // L copies a link to this question, as the button does.
  usePageShortcut(
    'copyLink',
    () => void copyLink(calculatorUrl({ dice: notations, question }), t),
  );
  const wide = useWideCalculator();
  if (wide)
    return (
      <ChancesWide
        notations={notations}
        setNotations={setNotations}
        question={question}
        setQuestion={setQuestion}
        link={{ dice: notations, question }}
        maxPools={MAX_POOLS}
      />
    );
  const parsed = notations.map((notation) => app.parse(notation));
  const firstPool = parsed.find((p) => p.ok);
  const contenders = parsed.flatMap((result, index) =>
    result.ok && result.pool.entries.length > 0
      ? [{ index, pool: result.pool }]
      : [],
  );

  const answers = parsed.flatMap((result, index) => {
    if (!result.ok || result.pool.entries.length === 0) return [];
    const reply = answer(result.pool, question);
    return reply.kind === 'answer'
      ? [
          {
            index,
            pool: formatPool(result.pool),
            probability: reply.probability,
          },
        ]
      : [];
  });

  return (
    <div className="space-y-4" data-testid="chances">
      <Card
        title={t('calculator.question')}
        headingLevel={3}
        actions={<CopyLinkButton calculator={{ dice: notations, question }} />}
      >
        <QuestionEditor
          question={question}
          onChange={setQuestion}
          pool={firstPool?.ok ? firstPool.pool : undefined}
        />
        {/* The answer right under the question it answers: on a phone the pool's card pushes the full figures below
            the fold, and a changed number should show its chance where it was typed. */}
        {answers.length > 0 && (
          <output
            className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3"
            data-testid="calc-answers"
          >
            {answers.map(({ index, pool, probability }) => (
              <span
                key={index}
                className="text-lg font-semibold tabular"
                data-testid={`calc-answer-${index}`}
              >
                {t('calculator.answerFor', {
                  chance: formatPercent(probability, locale),
                  pool,
                })}
              </span>
            ))}
          </output>
        )}
      </Card>
      {notations.map((notation, index) => {
        const result = parsed[index];
        const reply =
          result.ok && result.pool.entries.length > 0
            ? answer(result.pool, question)
            : undefined;
        const label = t('calculator.poolLabel', {
          letter: String.fromCharCode(65 + index),
        });
        return (
          <Card
            key={index}
            title={label}
            headingLevel={3}
            testId={`calc-pool-${index}`}
            actions={
              notations.length > 1 && (
                <button
                  type="button"
                  className={quietButton}
                  onClick={() =>
                    setNotations((list) => list.filter((_, i) => i !== index))
                  }
                  aria-label={t('calculator.removePool', { pool: label })}
                >
                  ✕
                </button>
              )
            }
          >
            <PoolBuilder
              notation={notation}
              onChange={(next) =>
                setNotations((list) =>
                  list.map((n, i) => (i === index ? next : n)),
                )
              }
              testId={`calc-builder-${index}`}
            />
            {reply?.kind === 'symbols' && (
              <p className="mt-3 text-sm text-danger">
                {t('calculator.symbolsNoSum')}
              </p>
            )}
            {reply?.kind === 'answer' && result.ok && (
              <div className="mt-4 space-y-4">
                {/* Side by side where there is room, one figure a row on a phone (see Figure). */}
                <div className="@container/figures">
                  <div className="grid grid-cols-3 gap-3 @max-md/figures:grid-cols-1">
                    <Figure
                      label={questionText(question)}
                      value={formatPercent(reply.probability, locale)}
                      infoTitle={t('calculator.probabilityTitle')}
                      large
                      testId={`calc-probability-${index}`}
                      info={
                        <>
                          <p>
                            {t(
                              question.kind === 'sum'
                                ? 'explain.calcSum'
                                : 'explain.calcCount',
                            )}
                          </p>
                          <Formula>
                            {question.kind === 'sum'
                              ? 'Σ P(X = x) over the asked range'
                              : 'P(K ≥ k), K ~ Poisson-binomial(p₁ … pₙ)'}
                          </Formula>
                          <Inputs
                            rows={[
                              [t('explain.pool'), formatPool(result.pool)],
                              [
                                t('calculator.question'),
                                questionText(question),
                              ],
                              [
                                t('explain.result'),
                                formatPercent(reply.probability, locale),
                              ],
                            ]}
                          />
                        </>
                      }
                    />
                    <Figure
                      label={t('calculator.mean')}
                      value={formatNumber(reply.summary.mean, locale)}
                      infoTitle={t('calculator.mean')}
                      info={
                        <>
                          <p>{t('explain.mean')}</p>
                          <Formula>{'E[X] = Σ x · P(X = x)'}</Formula>
                          <Inputs
                            rows={[
                              [t('explain.pool'), formatPool(result.pool)],
                              [
                                t('calculator.sd'),
                                formatNumber(
                                  reply.summary.standardDeviation,
                                  locale,
                                ),
                              ],
                            ]}
                          />
                        </>
                      }
                    />
                    <Figure
                      label={t('calculator.median')}
                      value={formatNumber(reply.summary.median, locale)}
                      infoTitle={t('calculator.median')}
                      info={
                        <>
                          <p>{t('explain.median')}</p>
                          <Formula>
                            {'median = min { x : P(X ≤ x) ≥ ½ }'}
                          </Formula>
                          <Inputs
                            rows={[
                              [t('explain.pool'), formatPool(result.pool)],
                            ]}
                          />
                        </>
                      }
                    />
                  </div>
                </div>
                <BarChart
                  title={t(
                    question.kind === 'sum'
                      ? 'calculator.chartSum'
                      : 'calculator.chartCount',
                    { pool: formatPool(result.pool) },
                  )}
                  description={t('calculator.chartDescription')}
                  bars={chartBars(reply).map((bar) => ({
                    label: formatBin(bar.bin, locale),
                    tick: formatBinTick(bar.bin, locale),
                    value: bar.probability,
                    // Wholly inside the asked range, or the part inside for a range of totals it cuts.
                    highlighted:
                      bar.inRange > 0 && bar.inRange >= bar.probability,
                    highlightedPart: bar.inRange,
                  }))}
                  valueName={t('calculator.probability')}
                  formatValue={(value) => formatPercent(value, locale)}
                  testId={`calc-chart-${index}`}
                />
              </div>
            )}
          </Card>
        );
      })}
      {notations.length < MAX_POOLS && (
        <button
          type="button"
          className={`${secondaryButton} w-full`}
          onClick={() =>
            setNotations((list) => [
              ...list,
              list.length === 1 ? '2d10' : '1d20',
            ])
          }
          data-testid="calc-add-pool"
        >
          {t('calculator.addPool')}
        </button>
      )}
      {notations.length > 1 && (
        <Comparison notations={notations} question={question} />
      )}
      {app.settings.features.oddsLab && (
        <>
          <HeadToHead contenders={contenders} />
          <Fingerprint contenders={contenders} />
        </>
      )}
    </div>
  );
}

function Comparison({
  notations,
  question,
}: {
  notations: string[];
  question: Question;
}) {
  const { t, locale } = useI18n();
  const app = useAppState();
  const rows = notations.flatMap((notation, index) => {
    const parsed = app.parse(notation);
    if (!parsed.ok || parsed.pool.entries.length === 0) return [];
    const reply = answer(parsed.pool, question);
    return reply.kind === 'answer'
      ? [{ index, notation: formatPool(parsed.pool), reply }]
      : [];
  });
  if (rows.length < 2) return null;
  const best = rows.reduce((a, b) =>
    b.reply.probability > a.reply.probability ? b : a,
  );
  return (
    <Card
      title={t('calculator.compare')}
      headingLevel={3}
      testId="calc-compare"
    >
      <table className="w-full text-sm tabular">
        <thead>
          <tr className="text-left">
            <th scope="col" className="py-1">
              {t('explain.pool')}
            </th>
            <th scope="col">{t('calculator.probability')}</th>
            <th scope="col">{t('calculator.mean')}</th>
            <th scope="col">{t('calculator.sd')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.index} className="border-t border-border">
              <th scope="row" className="py-1 text-left font-mono">
                {row.notation}{' '}
                {row === best && (
                  <span className="ml-1 rounded bg-accent px-1 font-sans text-xs text-accent-foreground">
                    {t('calculator.best')}
                  </span>
                )}
              </th>
              <td>{formatPercent(row.reply.probability, locale)}</td>
              <td>{formatNumber(row.reply.summary.mean, locale)}</td>
              <td>
                {formatNumber(row.reply.summary.standardDeviation, locale)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

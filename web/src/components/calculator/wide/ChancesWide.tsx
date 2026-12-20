'use client';

import { Fragment, useState } from 'react';

import { formatPool } from '@/engine/notation';
import type { Pool } from '@/engine/dice';
import { CopyLinkButton } from '@/components/palette/CopyLinkButton';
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

import { BarChart } from '../../charts/BarChart';
import { card, secondaryButton } from '../../ui/classes';
import { Formula, InfoButton, Inputs } from '../../ui/Info';
import { Fingerprint } from '../Fingerprint';
import { HeadToHead } from '../HeadToHead';
import { useQuestionControls, useQuestionText } from '../QuestionEditor';
import { ChipFigure, QuestionCard, useOneIn } from './layout';
import { PoolField, PoolMessage, PoolPicker } from './PoolParts';
import { Sentence } from './Sentence';
import { TotalsTable } from './TotalsTable';

const LETTERS = ['A', 'B', 'C'];

/** The pool fields inside the sentence: "3d6", or "3d6, 2d10 or 1d20" with a ✕ on each pool but the first. */
export function PoolFields({
  notations,
  onChange,
  onRemove,
  active,
  onActive,
  testId,
}: {
  notations: readonly string[];
  onChange: (index: number, notation: string) => void;
  onRemove?: (index: number) => void;
  active: number;
  onActive: (index: number) => void;
  testId: (index: number) => string;
}) {
  const { t } = useI18n();
  const several = notations.length > 1;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-3">
      {notations.map((notation, index) => {
        const label = several
          ? t('calculator.poolLabel', { letter: LETTERS[index] })
          : t('builder.notation');
        return (
          <Fragment key={index}>
            <span className="relative inline-flex">
              <PoolField
                notation={notation}
                onChange={(next) => onChange(index, next)}
                testId={testId(index)}
                label={label}
                letter={several ? LETTERS[index] : undefined}
                active={index === active}
                onFocus={() => onActive(index)}
              />
              {onRemove && index > 0 && (
                <button
                  type="button"
                  className="absolute -top-2.5 -right-2.5 inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-card text-xs font-bold text-muted-foreground hover:text-foreground"
                  onClick={() => onRemove(index)}
                  aria-label={t('calculator.removePool', { pool: label })}
                >
                  ✕
                </button>
              )}
            </span>
            {index < notations.length - 2 && (
              <span className="text-muted-foreground">,</span>
            )}
            {index === notations.length - 2 && (
              <span className="text-muted-foreground">
                {t('calculator.sentence.or')}
              </span>
            )}
          </Fragment>
        );
      })}
    </span>
  );
}

/** The answer "9.3% with 3d6" with its chance large, in whatever order the language puts the two. */
export function BigAnswer({
  chance,
  pool,
  size,
}: {
  chance: string;
  pool: string;
  size: 'huge' | 'large';
}) {
  const { t } = useI18n();
  const [before, after] = t('calculator.answerFor', {
    chance: '\u0001',
    pool,
  }).split('\u0001');
  return (
    <>
      {before}
      <span
        className={`font-extrabold tracking-tight ${size === 'huge' ? 'text-7xl' : 'text-5xl'}`}
      >
        {chance}
      </span>
      <span className="text-base font-medium text-muted-foreground">
        {after}
      </span>
    </>
  );
}

/**
 * Chances on a wide screen: the question as a sentence with every pool in it, then the answer for each pool, the chart
 * and every total of the pool charted beside it, the comparison and, with the odds lab, head to head and fingerprint.
 */
export function ChancesWide({
  notations,
  setNotations,
  question,
  setQuestion,
  link,
  maxPools,
}: {
  notations: readonly string[];
  setNotations: (update: (list: string[]) => string[]) => void;
  question: Question;
  setQuestion: (question: Question) => void;
  link: CalculatorLink;
  maxPools: number;
}) {
  const { t, locale } = useI18n();
  const app = useAppState();
  const questionText = useQuestionText();
  const oneIn = useOneIn();
  const [activeChoice, setActive] = useState(0);
  const [chartChoice, setChartPool] = useState(0);
  const active = Math.min(activeChoice, notations.length - 1);
  const parsed = notations.map((notation) => app.parse(notation));
  const firstPool = parsed.find((p) => p.ok);
  const controls = useQuestionControls(
    question,
    setQuestion,
    firstPool?.ok ? firstPool.pool : undefined,
  );
  const setNotation = (index: number, next: string) =>
    setNotations((list) => list.map((n, i) => (i === index ? next : n)));
  const remove = (index: number) => {
    setNotations((list) => list.filter((_, i) => i !== index));
    setActive(0);
    setChartPool(0);
  };
  const addPool = () => {
    setNotations((list) => [...list, list.length === 1 ? '2d10' : '1d20']);
    setActive(notations.length);
  };

  const valid = parsed.flatMap((result, index) =>
    result.ok && result.pool.entries.length > 0
      ? [{ index, pool: result.pool, reply: answer(result.pool, question) }]
      : [],
  );
  const answered = valid.flatMap(({ index, pool, reply }) =>
    reply.kind === 'answer' ? [{ index, pool, reply }] : [],
  );
  const contenders = valid.map(({ index, pool }) => ({ index, pool }));
  const symbolPools = valid.filter(({ reply }) => reply.kind === 'symbols');
  const best =
    answered.length > 1
      ? answered.reduce((a, b) =>
          b.reply.probability > a.reply.probability ? b : a,
        )
      : undefined;
  const charted =
    answered.find(({ index }) => index === chartChoice) ?? answered[0];
  const bars = charted ? chartBars(charted.reply) : [];
  const current = question.kind === 'sum' ? question.value : question.atLeast;
  const ask = (value: number) =>
    setQuestion(
      question.kind === 'sum'
        ? { ...question, value }
        : { ...question, atLeast: Math.max(0, value) },
    );

  const dice = (
    <PoolFields
      notations={notations}
      onChange={setNotation}
      onRemove={remove}
      active={active}
      onActive={setActive}
      testId={(index) => `calc-builder-${index}`}
    />
  );
  const sentence =
    question.kind === 'sum' ? (
      <Sentence
        template={t('calculator.sentence.chancesSum')}
        slots={{ dice, comparison: controls.comparison, value: controls.value }}
        testId="calc-sentence"
      />
    ) : (
      <Sentence
        template={t('calculator.sentence.chancesCount')}
        slots={{ dice, count: controls.count, face: controls.face }}
        testId="calc-sentence"
      />
    );

  return (
    <div className="space-y-5" data-testid="chances">
      <QuestionCard
        actions={
          <>
            <CopyLinkButton calculator={link} />
            {controls.kind}
          </>
        }
        sentence={sentence}
        messages={notations.map((notation, index) => (
          <PoolMessage
            key={index}
            notation={notation}
            testId={`calc-builder-${index}`}
            letter={notations.length > 1 ? LETTERS[index] : undefined}
          />
        ))}
        picker={
          <PoolPicker
            key={active}
            notation={notations[active]}
            onChange={(next) => setNotation(active, next)}
            testId={`calc-builder-${active}`}
            poolName={
              notations.length > 1
                ? t('calculator.poolLabel', { letter: LETTERS[active] })
                : t('calculator.thePool')
            }
            extra={
              notations.length < maxPools && (
                <button
                  type="button"
                  className={secondaryButton}
                  onClick={addPool}
                  data-testid="calc-add-pool"
                >
                  {t('calculator.addPool')}
                </button>
              )
            }
          />
        }
      />

      {symbolPools.length > 0 && (
        <p
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] border border-danger/40 bg-danger/5 px-4 py-3 text-sm text-danger"
        >
          {t('calculator.symbolsNoSum')}
        </p>
      )}

      {answered.length > 0 && charted && (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <section
            className={`${card} space-y-5`}
            aria-label={t('calculator.answer')}
          >
            <output
              className="flex flex-wrap items-end gap-x-12 gap-y-5"
              data-testid="calc-answers"
            >
              {answered.map(({ index, pool, reply }) => (
                <div key={index} data-testid={`calc-pool-${index}`}>
                  <div
                    className="flex flex-col gap-1"
                    data-figure
                    data-testid={`calc-probability-${index}`}
                  >
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <span className="font-semibold text-foreground">
                        {notations.length > 1
                          ? t('calculator.poolLabel', {
                              letter: LETTERS[index],
                            })
                          : t('calculator.probability')}
                      </span>
                      {best?.index === index && (
                        <span className="rounded bg-foreground px-1.5 text-xs font-bold text-background">
                          {t('calculator.best')}
                        </span>
                      )}
                      <InfoButton title={t('calculator.probabilityTitle')}>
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
                            [t('explain.pool'), formatPool(pool)],
                            [t('calculator.question'), questionText(question)],
                            [
                              t('explain.result'),
                              formatPercent(reply.probability, locale),
                            ],
                          ]}
                        />
                      </InfoButton>
                    </div>
                    <p
                      className="flex flex-wrap items-baseline gap-x-2 leading-none tabular"
                      data-testid={`calc-answer-${index}`}
                      data-figure-value
                    >
                      <BigAnswer
                        chance={formatPercent(reply.probability, locale)}
                        pool={formatPool(pool)}
                        size={answered.length === 1 ? 'huge' : 'large'}
                      />
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {oneIn(reply.probability)} · {questionText(question)}
                    </p>
                  </div>
                </div>
              ))}
            </output>

            <div className="space-y-3 border-t border-border pt-4">
              <div className="flex flex-wrap items-center gap-2">
                {answered.length > 1 && (
                  <div
                    role="group"
                    aria-label={t('calculator.chartFor')}
                    className="flex gap-1 rounded-lg border border-control-border bg-muted p-1"
                  >
                    {answered.map(({ index }) => (
                      <button
                        key={index}
                        type="button"
                        className="min-h-8 rounded-md px-3 text-sm font-semibold text-muted-foreground hover:text-foreground aria-pressed:bg-foreground aria-pressed:text-background"
                        aria-pressed={index === charted.index}
                        onClick={() => setChartPool(index)}
                      >
                        {t('calculator.poolLabel', { letter: LETTERS[index] })}
                      </button>
                    ))}
                  </div>
                )}
                <ChipFigure
                  label={t('calculator.mean')}
                  value={formatNumber(charted.reply.summary.mean, locale)}
                  infoTitle={t('calculator.mean')}
                  testId="calc-mean"
                  info={
                    <>
                      <p>{t('explain.mean')}</p>
                      <Formula>{'E[X] = Σ x · P(X = x)'}</Formula>
                      <Inputs
                        rows={[
                          [t('explain.pool'), formatPool(charted.pool)],
                          [
                            t('calculator.sd'),
                            formatNumber(
                              charted.reply.summary.standardDeviation,
                              locale,
                            ),
                          ],
                        ]}
                      />
                    </>
                  }
                />
                <ChipFigure
                  label={t('calculator.median')}
                  value={formatNumber(charted.reply.summary.median, locale)}
                  infoTitle={t('calculator.median')}
                  testId="calc-median"
                  info={
                    <>
                      <p>{t('explain.median')}</p>
                      <Formula>{'median = min { x : P(X ≤ x) ≥ ½ }'}</Formula>
                      <Inputs
                        rows={[[t('explain.pool'), formatPool(charted.pool)]]}
                      />
                    </>
                  }
                />
                <ChipFigure
                  label={t('calculator.sd')}
                  value={formatNumber(
                    charted.reply.summary.standardDeviation,
                    locale,
                  )}
                  infoTitle={t('calculator.sd')}
                  testId="calc-sd"
                  info={
                    <>
                      <p>{t('explain.sd')}</p>
                      <Formula>{'σ = √(Σ (x − μ)² · P(X = x))'}</Formula>
                      <Inputs
                        rows={[[t('explain.pool'), formatPool(charted.pool)]]}
                      />
                    </>
                  }
                />
              </div>
              <BarChart
                title={t(
                  question.kind === 'sum'
                    ? 'calculator.chartSum'
                    : 'calculator.chartCount',
                  { pool: formatPool(charted.pool) },
                )}
                description={t('calculator.chartDescription')}
                bars={bars.map((bar) => ({
                  label: formatBin(bar.bin, locale),
                  tick: formatBinTick(bar.bin, locale),
                  value: bar.probability,
                  highlighted:
                    bar.inRange > 0 && bar.inRange >= bar.probability,
                  highlightedPart: bar.inRange,
                }))}
                valueName={t('calculator.probability')}
                formatValue={(value) => formatPercent(value, locale)}
                testId={`calc-chart-${charted.index}`}
                onPick={(index) => ask(bars[index].bin.from)}
              />
              <p className="text-xs text-muted-foreground">
                {t('calculator.clickBar')}
              </p>
            </div>
          </section>
          <TotalsTable
            title={t(
              question.kind === 'sum'
                ? 'calculator.everyTotal'
                : 'calculator.everyCount',
              { pool: formatPool(charted.pool) },
            )}
            valueName={t(
              question.kind === 'sum'
                ? 'calculator.total'
                : 'calculator.diceCountColumn',
            )}
            reply={charted.reply}
            bars={bars}
            current={current}
            onPick={ask}
          />
        </div>
      )}

      {answered.length > 1 && (
        <ComparisonTable rows={answered} best={best?.index} />
      )}
      {app.settings.features.oddsLab && (
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <HeadToHead contenders={contenders} />
          <Fingerprint contenders={contenders} />
        </div>
      )}
    </div>
  );
}

function ComparisonTable({
  rows,
  best,
}: {
  rows: readonly {
    index: number;
    pool: Pool;
    reply: Extract<ReturnType<typeof answer>, { kind: 'answer' }>;
  }[];
  best: number | undefined;
}) {
  const { t, locale } = useI18n();
  return (
    <section className={card} data-testid="calc-compare">
      <h3 className="mb-3 text-base font-semibold">
        {t('calculator.compare')}
      </h3>
      <table className="w-full text-sm tabular">
        <thead>
          <tr className="text-left text-muted-foreground">
            <th scope="col" className="py-1 font-semibold">
              {t('explain.pool')}
            </th>
            <th scope="col" className="font-semibold">
              {t('calculator.probability')}
            </th>
            <th scope="col" className="font-semibold">
              {t('calculator.mean')}
            </th>
            <th scope="col" className="font-semibold">
              {t('calculator.median')}
            </th>
            <th scope="col" className="font-semibold">
              {t('calculator.sd')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ index, pool, reply }) => (
            <tr key={index} className="border-t border-border">
              <th scope="row" className="py-2 text-left font-semibold">
                {t('calculator.poolLabel', { letter: LETTERS[index] })} ·{' '}
                <span className="font-mono">{formatPool(pool)}</span>
                {index === best && (
                  <span className="ml-2 rounded bg-foreground px-1.5 font-sans text-xs text-background">
                    {t('calculator.best')}
                  </span>
                )}
              </th>
              <td>{formatPercent(reply.probability, locale)}</td>
              <td>{formatNumber(reply.summary.mean, locale)}</td>
              <td>{formatNumber(reply.summary.median, locale)}</td>
              <td>{formatNumber(reply.summary.standardDeviation, locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

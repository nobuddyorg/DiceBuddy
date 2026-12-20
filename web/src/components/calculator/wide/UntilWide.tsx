'use client';

import { CopyLinkButton } from '@/components/palette/CopyLinkButton';
import { attemptsFor, expectedAttempts, successWithin } from '@/engine/until';
import { useI18n } from '@/i18n/useI18n';
import type { CalculatorLink } from '@/lib/deepLink';
import { formatNumber, formatPercent } from '@/lib/format';
import { useAppState } from '@/state/AppState';
import type { Answer, Question } from '@/state/calculator';

import { BarChart } from '../../charts/BarChart';
import { card } from '../../ui/classes';
import { Formula } from '../../ui/Info';
import { NumberField } from '../../ui/NumberField';
import { useQuestionControls, useQuestionText } from '../QuestionEditor';
import { SeveralHits } from '../SeveralHits';
import { PoolFields } from './ChancesWide';
import { LeadFigure, QuestionCard, SideFigure } from './layout';
import { PoolMessage, PoolPicker } from './PoolParts';
import { Sentence } from './Sentence';

/** The most rolls the chart draws a bar for; the figures go on for any number. */
const MAX_BARS = 40;

/**
 * Until it works on a wide screen: "How many rolls until 1d6 rolls a sum of exactly 6?" with the rolls allowed, then
 * the rolls for 90 % large, the other figures beside it, how the chance grows roll by roll, and several hits beside.
 */
export function UntilWide({
  notation,
  setNotation,
  question,
  setQuestion,
  attempts,
  setAttempts,
  hits,
  setHits,
  link,
  reply,
  inputs,
}: {
  notation: string;
  setNotation: (notation: string) => void;
  question: Question;
  setQuestion: (question: Question) => void;
  attempts: number;
  setAttempts: (attempts: number) => void;
  hits: number;
  setHits: (hits: number) => void;
  link: CalculatorLink;
  reply: Answer | undefined;
  inputs: (extra?: (readonly [string, string])[]) => React.ReactNode;
}) {
  const { t, tCount, locale } = useI18n();
  const app = useAppState();
  const questionText = useQuestionText();
  const parsed = app.parse(notation);
  const controls = useQuestionControls(
    question,
    setQuestion,
    parsed.ok ? parsed.pool : undefined,
  );
  const p = reply?.kind === 'answer' ? reply.probability : undefined;

  const dice = (
    <PoolFields
      notations={[notation]}
      onChange={(_, next) => setNotation(next)}
      active={0}
      onActive={() => undefined}
      testId={() => 'until-builder'}
    />
  );
  const rolls = (
    <NumberField
      min={1}
      max={10000}
      className="h-12 w-28 rounded-xl border-2 border-control-border bg-muted px-2 text-center text-2xl font-bold text-foreground tabular focus-visible:border-foreground"
      value={attempts}
      onChange={setAttempts}
      aria-label={t('until.withinLabel')}
      data-testid="until-attempts"
    />
  );
  const forChance = (target: number) =>
    t('until.forChance', { chance: formatPercent(target, locale) });
  const forFigure = (target: number) => ({
    label: forChance(target),
    infoTitle: forChance(target),
    info: (
      <>
        <p>{t('explain.untilFor')}</p>
        <Formula>{'n = ⌈ ln(1 − target) / ln(1 − p) ⌉'}</Formula>
        {inputs([[t('until.target'), formatPercent(target, locale)]])}
      </>
    ),
  });

  const for90 = p === undefined ? Infinity : attemptsFor(p, 0.9);
  const barCount = Math.min(
    MAX_BARS,
    Math.max(12, attempts + 2, Number.isFinite(for90) ? for90 + 1 : 12),
  );

  return (
    <div className="space-y-5" data-testid="until">
      <QuestionCard
        actions={
          <>
            <CopyLinkButton calculator={link} />
            {controls.kind}
          </>
        }
        sentence={
          <div className="space-y-3">
            {question.kind === 'sum' ? (
              <Sentence
                template={t('calculator.sentence.untilSum')}
                slots={{
                  dice,
                  comparison: controls.comparison,
                  value: controls.value,
                }}
                testId="calc-sentence"
              />
            ) : (
              <Sentence
                template={t('calculator.sentence.untilCount')}
                slots={{ dice, count: controls.count, face: controls.face }}
                testId="calc-sentence"
              />
            )}
            <PoolMessage notation={notation} testId="until-builder" />
            <Sentence
              template={t('calculator.sentence.rolls')}
              slots={{ rolls }}
            />
          </div>
        }
        picker={
          <PoolPicker
            notation={notation}
            onChange={setNotation}
            testId="until-builder"
            poolName={t('calculator.thePool')}
          />
        }
      />

      {reply?.kind === 'symbols' && (
        <p
          role="status"
          className="rounded-[var(--radius-card)] border border-danger/40 bg-danger/5 px-4 py-3 text-sm text-danger"
        >
          {t('calculator.symbolsNoSum')}
        </p>
      )}

      {p !== undefined && (
        <div
          className={`grid items-start gap-5 ${app.settings.features.oddsLab ? 'xl:grid-cols-[minmax(0,1fr)_24rem]' : ''}`}
        >
          <section
            className={`${card} space-y-5`}
            aria-label={t('until.results', { success: questionText(question) })}
          >
            <div className="flex flex-wrap items-end gap-x-10 gap-y-5">
              <LeadFigure
                {...forFigure(0.9)}
                value={
                  <span className="text-7xl">
                    {formatNumber(for90, locale)}
                  </span>
                }
                note={t('until.results', { success: questionText(question) })}
                testId="until-for-90"
              />
              <span className="flex-1" />
              <div className="grid grid-cols-2 gap-x-10 gap-y-5 2xl:grid-cols-4">
                <SideFigure
                  label={t('until.perRoll')}
                  value={formatPercent(p, locale)}
                  infoTitle={t('until.perRoll')}
                  testId="until-p"
                  info={
                    <>
                      <p>{t('explain.untilP')}</p>
                      {inputs()}
                    </>
                  }
                />
                <SideFigure
                  label={t('until.average')}
                  value={
                    p > 0 ? formatNumber(expectedAttempts(p), locale, 1) : '∞'
                  }
                  infoTitle={t('until.average')}
                  testId="until-average"
                  info={
                    <>
                      <p>{t('explain.untilAverage')}</p>
                      <Formula>{'E[N] = 1 / p'}</Formula>
                      {inputs()}
                    </>
                  }
                />
                <SideFigure
                  label={tCount('until.within', attempts)}
                  value={formatPercent(successWithin(p, attempts), locale)}
                  infoTitle={tCount('until.within', attempts)}
                  testId="until-within"
                  info={
                    <>
                      <p>{t('explain.untilWithin')}</p>
                      <Formula>{`P(N ≤ n) = 1 − (1 − p)^n`}</Formula>
                      {inputs([['n', String(attempts)]])}
                    </>
                  }
                />
                <SideFigure
                  {...forFigure(0.5)}
                  value={formatNumber(attemptsFor(p, 0.5), locale)}
                  testId="until-for-50"
                />
              </div>
            </div>
            <div className="space-y-2 border-t border-border pt-4">
              <BarChart
                title={t('until.chart')}
                description={t('until.chartDescription')}
                bars={Array.from({ length: barCount }, (_, index) => {
                  const n = index + 1;
                  return {
                    label: formatNumber(n, locale),
                    value: successWithin(p, n),
                    highlighted: n <= attempts,
                  };
                })}
                valueName={t('until.chartValue')}
                formatValue={(value) => formatPercent(value, locale)}
                testId="until-chart"
                onPick={(index) => setAttempts(index + 1)}
              />
              <p className="text-xs text-muted-foreground">
                {t('until.clickBar')}
              </p>
            </div>
          </section>
          {app.settings.features.oddsLab && (
            <SeveralHits
              p={p}
              rolls={attempts}
              hits={hits}
              onHits={setHits}
              inputs={inputs}
            />
          )}
        </div>
      )}
    </div>
  );
}

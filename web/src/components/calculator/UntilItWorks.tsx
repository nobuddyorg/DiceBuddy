'use client';

import { useId, useState } from 'react';

import { formatPool } from '@/engine/notation';
import { attemptsFor, expectedAttempts, successWithin } from '@/engine/until';
import { CopyLinkButton } from '@/components/palette/CopyLinkButton';
import { calculatorUrl, copyLink } from '@/components/palette/links';
import { usePageShortcut } from '@/components/palette/usePowerTools';
import { useI18n } from '@/i18n/useI18n';
import type { CalculatorLink } from '@/lib/deepLink';
import { formatNumber, formatPercent } from '@/lib/format';
import { useAppState } from '@/state/AppState';
import { answer, type Question } from '@/state/calculator';

import { PoolBuilder } from '../roll/PoolBuilder';
import { Card } from '../ui/Card';
import { input } from '../ui/classes';
import { Figure, Formula, Inputs } from '../ui/Info';
import { QuestionEditor, useQuestionText } from './QuestionEditor';
import { SeveralHits } from './SeveralHits';
import { useWideCalculator } from './wide/layout';
import { UntilWide } from './wide/UntilWide';
import { NumberField } from '../ui/NumberField';

/** Repeated attempts: how many rolls until the first success, and the chance within a number of rolls. */
export function UntilItWorks({ initial }: { initial?: CalculatorLink } = {}) {
  const { t, locale, tCount } = useI18n();
  const app = useAppState();
  const lab = app.settings.features.oddsLab;
  const questionText = useQuestionText();
  const attemptsId = useId();
  const [notation, setNotation] = useState(initial?.dice[0] ?? '1d6');
  const [question, setQuestion] = useState<Question>(
    () =>
      initial?.question ?? {
        kind: 'sum',
        comparison: 'exactly',
        value: 6,
      },
  );
  const [attempts, setAttempts] = useState(initial?.rolls ?? 5);
  const [hits, setHits] = useState(initial?.hits ?? 2);
  const link: CalculatorLink = {
    tab: 'until',
    dice: [notation],
    question,
    rolls: attempts,
    ...(lab ? { hits } : {}),
  };
  // L copies a link to this question, as the button does.
  usePageShortcut('copyLink', () => void copyLink(calculatorUrl(link), t));
  const wide = useWideCalculator();
  const parsed = app.parse(notation);
  const reply =
    parsed.ok && parsed.pool.entries.length > 0
      ? answer(parsed.pool, question)
      : undefined;
  const p = reply?.kind === 'answer' ? reply.probability : undefined;
  const inputs = (extra: (readonly [string, string])[] = []) => (
    <Inputs
      rows={[
        [t('explain.pool'), parsed.ok ? formatPool(parsed.pool) : notation],
        [t('until.success'), questionText(question)],
        ['p', p === undefined ? '–' : formatPercent(p, locale)],
        ...extra,
      ]}
    />
  );

  if (wide)
    return (
      <UntilWide
        notation={notation}
        setNotation={setNotation}
        question={question}
        setQuestion={setQuestion}
        attempts={attempts}
        setAttempts={setAttempts}
        hits={hits}
        setHits={setHits}
        link={link}
        reply={reply}
        inputs={inputs}
      />
    );

  return (
    <div className="space-y-4" data-testid="until">
      <Card
        title={t('until.setup')}
        headingLevel={3}
        actions={<CopyLinkButton calculator={link} />}
      >
        <div className="space-y-4">
          <PoolBuilder
            notation={notation}
            onChange={setNotation}
            testId="until-builder"
          />
          <QuestionEditor
            question={question}
            onChange={setQuestion}
            pool={parsed.ok ? parsed.pool : undefined}
          />
        </div>
      </Card>
      {reply?.kind === 'symbols' && (
        <p className="text-sm text-danger">{t('calculator.symbolsNoSum')}</p>
      )}
      {p !== undefined && (
        <Card
          title={t('until.results', { success: questionText(question) })}
          headingLevel={3}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Figure
              label={t('until.perRoll')}
              value={formatPercent(p, locale)}
              infoTitle={t('until.perRoll')}
              info={
                <>
                  <p>{t('explain.untilP')}</p>
                  {inputs()}
                </>
              }
              testId="until-p"
            />
            <Figure
              label={t('until.average')}
              value={p > 0 ? formatNumber(expectedAttempts(p), locale, 1) : '∞'}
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
            <div className="space-y-2">
              <label htmlFor={attemptsId} className="text-sm font-semibold">
                {t('until.withinLabel')}
              </label>
              <NumberField
                id={attemptsId}
                min={1}
                max={10000}
                className={`${input} w-28`}
                value={attempts}
                onChange={setAttempts}
                data-testid="until-attempts"
              />
              <Figure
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
            </div>
            <div className="space-y-3">
              {[0.5, 0.9].map((target) => (
                <Figure
                  key={target}
                  label={t('until.forChance', {
                    chance: formatPercent(target, locale),
                  })}
                  value={formatNumber(attemptsFor(p, target), locale)}
                  infoTitle={t('until.forChance', {
                    chance: formatPercent(target, locale),
                  })}
                  testId={`until-for-${target * 100}`}
                  info={
                    <>
                      <p>{t('explain.untilFor')}</p>
                      <Formula>{'n = ⌈ ln(1 − target) / ln(1 − p) ⌉'}</Formula>
                      {inputs([
                        [t('until.target'), formatPercent(target, locale)],
                      ])}
                    </>
                  }
                />
              ))}
            </div>
          </div>
        </Card>
      )}
      {lab && p !== undefined && (
        <SeveralHits
          p={p}
          rolls={attempts}
          hits={hits}
          onHits={setHits}
          inputs={inputs}
        />
      )}
    </div>
  );
}

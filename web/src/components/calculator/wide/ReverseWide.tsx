'use client';

import { CopyLinkButton } from '@/components/palette/CopyLinkButton';
import { sendCalculatorLink } from '@/components/palette/links';
import { formatPool } from '@/engine/notation';
import {
  REVERSE_MAX_DICE,
  type Candidate,
  type SumComparison,
  type SumCondition,
} from '@/engine/reverse';
import { useI18n } from '@/i18n/useI18n';
import type { CalculatorLink } from '@/lib/deepLink';
import { formatPercent } from '@/lib/format';
import { useAppState } from '@/state/AppState';

import { card, secondaryButton } from '../../ui/classes';
import { Formula, InfoButton, Inputs } from '../../ui/Info';
import { NumberField } from '../../ui/NumberField';
import { Segmented } from '../../ui/Segmented';
import { FewestDice, ReachableTotal } from '../GoalTools';
import { Stepper } from '../QuestionEditor';
import { QuestionCard } from './layout';
import { Sentence } from './Sentence';

/**
 * Which dice? on a wide screen: "Which dice give a 50 % chance that the sum is at least 15?", the closest pools as a
 * ranked list (each opens in Chances), and with the odds lab the fewest dice of one kind and the reachable total beside.
 */
export function ReverseWide({
  comparison,
  setComparison,
  value,
  setValue,
  target,
  setTarget,
  dieText,
  setDieText,
  reach,
  setReach,
  condition,
  conditionText,
  results,
  link,
}: {
  comparison: SumComparison;
  setComparison: (comparison: SumComparison) => void;
  value: number;
  setValue: (value: number) => void;
  target: number;
  setTarget: (target: number) => void;
  dieText: string;
  setDieText: (text: string) => void;
  reach: string;
  setReach: (notation: string) => void;
  condition: SumCondition;
  conditionText: string;
  results: readonly Candidate[];
  link: CalculatorLink;
}) {
  const { t, locale } = useI18n();
  const app = useAppState();
  const lab = app.settings.features.oddsLab;
  const goal = target / 100;

  return (
    <div className="space-y-5" data-testid="reverse">
      <QuestionCard
        actions={<CopyLinkButton calculator={link} />}
        sentence={
          <Sentence
            template={t('calculator.sentence.reverse')}
            slots={{
              target: (
                <NumberField
                  min={0}
                  max={100}
                  whole={false}
                  className="h-12 w-24 rounded-xl border-2 border-control-border bg-muted px-2 text-center text-2xl font-bold text-foreground tabular focus-visible:border-foreground"
                  value={target}
                  onChange={setTarget}
                  aria-label={t('reverse.target')}
                  data-testid="reverse-target"
                />
              ),
              comparison: (
                <Segmented
                  large
                  label={t('calculator.comparison')}
                  options={(['exactly', 'atLeast', 'atMost'] as const).map(
                    (c) => ({ value: c, label: t(`calculator.${c}`) }),
                  )}
                  value={comparison}
                  onChange={setComparison}
                  testId="reverse-comparison"
                />
              ),
              value: (
                <Stepper
                  label={t('calculator.value')}
                  value={value}
                  onChange={setValue}
                  testId="reverse-value"
                />
              ),
            }}
            testId="calc-sentence"
          />
        }
        messages={
          <p className="text-sm text-muted-foreground">
            {t('reverse.range', { max: REVERSE_MAX_DICE })}
          </p>
        }
      />

      <div
        className={`grid items-start gap-5 ${lab ? 'xl:grid-cols-[minmax(0,1fr)_24rem]' : ''}`}
      >
        <section className={card}>
          <h3 className="mb-3 text-base font-semibold">
            {t('reverse.results', {
              condition: conditionText,
              target: formatPercent(goal, locale),
            })}
          </h3>
          <ol className="space-y-1" data-testid="reverse-results">
            {results.map((candidate, index) => {
              const pool = formatPool(candidate.pool);
              const gap = candidate.probability - goal;
              return (
                <li
                  key={pool}
                  className={`flex items-center gap-4 rounded-lg px-3 py-2 ${index === 0 ? 'bg-muted' : ''}`}
                  data-figure
                >
                  <span className="w-7 shrink-0 text-right text-sm text-muted-foreground tabular">
                    {index + 1}.
                  </span>
                  <span className="w-36 font-mono text-lg font-bold">
                    {pool}
                  </span>
                  <span
                    aria-hidden="true"
                    className="relative h-2 flex-1 rounded-full bg-muted"
                  >
                    <span
                      className="absolute inset-y-0 left-0 rounded-full bg-muted-foreground/60"
                      style={{ width: `${candidate.probability * 100}%` }}
                    />
                    <span
                      className="absolute -inset-y-1 w-0.5 bg-accent"
                      style={{ left: `${Math.min(100, target)}%` }}
                    />
                  </span>
                  <span
                    className="w-16 text-right font-bold tabular"
                    data-figure-value
                  >
                    {formatPercent(candidate.probability, locale)}
                  </span>
                  <span className="w-20 text-right text-xs text-muted-foreground tabular">
                    {Math.abs(gap) < 0.0005
                      ? '±0'
                      : `${gap > 0 ? '+' : '−'}${formatPercent(Math.abs(gap), locale)}`}
                  </span>
                  <InfoButton title={t('reverse.infoTitle', { pool })}>
                    <p>{t('explain.reverse')}</p>
                    <Formula>{'|P(condition) − target|'}</Formula>
                    <Inputs
                      rows={[
                        [t('explain.pool'), pool],
                        [t('reverse.condition'), conditionText],
                        [
                          t('explain.result'),
                          formatPercent(candidate.probability, locale),
                        ],
                        [
                          t('reverse.gap'),
                          formatPercent(Math.abs(gap), locale),
                        ],
                      ]}
                    />
                  </InfoButton>
                  <button
                    type="button"
                    className={`${secondaryButton} min-h-9 px-3`}
                    onClick={() =>
                      sendCalculatorLink({
                        dice: [formatPool(candidate.pool)],
                        question: { kind: 'sum', comparison, value },
                      })
                    }
                    aria-label={t('reverse.useLabel', { pool })}
                    data-testid={`reverse-use-${index}`}
                  >
                    {t('reverse.use')}
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
        {lab && (
          <div className="space-y-5">
            <FewestDice
              dieText={dieText}
              onDieText={setDieText}
              condition={condition}
              conditionText={conditionText}
              target={goal}
            />
            <ReachableTotal
              notation={reach}
              onNotation={setReach}
              comparison={comparison}
              target={goal}
            />
          </div>
        )}
      </div>
    </div>
  );
}

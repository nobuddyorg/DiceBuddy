'use client';

import { useId } from 'react';

import { poolNumericFaces, poolSymbols, type Pool } from '@/engine/dice';
import type { FaceCondition } from '@/engine/distribution';
import type { SumComparison } from '@/engine/reverse';
import { useI18n } from '@/i18n/useI18n';
import type { Question } from '@/state/calculator';

import { input } from '../ui/classes';
import { Segmented } from '../ui/Segmented';
import { NumberField } from '../ui/NumberField';

const COMPARISONS: readonly SumComparison[] = ['exactly', 'atLeast', 'atMost'];

/** Edits a calculator question: sum exactly / at least / at most X, or at least N dice meeting a condition. */
export function QuestionEditor({
  question,
  onChange,
  pool,
  allowCount = true,
}: {
  question: Question;
  onChange: (q: Question) => void;
  pool: Pool | undefined;
  allowCount?: boolean;
}) {
  const { t } = useI18n();
  const valueId = useId();
  const atLeastId = useId();
  const conditionId = useId();
  const symbols = pool ? poolSymbols(pool) : [];
  const numericFaces = pool ? poolNumericFaces(pool) : [];

  const conditionValue = (condition: FaceCondition) =>
    condition.kind === 'symbol'
      ? `symbol:${condition.label}`
      : `${condition.kind}:${condition.value}`;
  const conditionText = useConditionText();
  const offered = [
    ...symbols.map((symbol) => `symbol:${symbol}`),
    ...numericFaces.flatMap((face) =>
      (['equals', 'atLeast', 'atMost'] as const).map(
        (kind) => `${kind}:${face}`,
      ),
    ),
  ];
  const parseCondition = (text: string): FaceCondition => {
    const [kind, rest] = [
      text.slice(0, text.indexOf(':')),
      text.slice(text.indexOf(':') + 1),
    ];
    if (kind === 'symbol') return { kind: 'symbol', label: rest };
    return {
      kind: kind as 'equals' | 'atLeast' | 'atMost',
      value: Number(rest),
    };
  };

  return (
    <div className="space-y-3" data-testid="question-editor">
      {allowCount && (
        <Segmented
          label={t('calculator.questionKind')}
          options={[
            { value: 'sum', label: t('calculator.sum') },
            { value: 'count', label: t('calculator.count') },
          ]}
          value={question.kind}
          onChange={(kind) =>
            onChange(
              kind === 'sum'
                ? { kind: 'sum', comparison: 'atLeast', value: 10 }
                : {
                    kind: 'count',
                    atLeast: 1,
                    condition: symbols.length
                      ? { kind: 'symbol', label: symbols[0] }
                      : { kind: 'equals', value: numericFaces.at(-1) ?? 6 },
                  },
            )
          }
          testId="question-kind"
        />
      )}
      {question.kind === 'sum' ? (
        <div className="flex flex-wrap items-end gap-2">
          <Segmented
            label={t('calculator.comparison')}
            options={COMPARISONS.map((comparison) => ({
              value: comparison,
              label: t(`calculator.${comparison}`),
            }))}
            value={question.comparison}
            onChange={(comparison) => onChange({ ...question, comparison })}
            testId="sum-comparison"
          />
          <label htmlFor={valueId} className="text-sm font-semibold">
            {t('calculator.value')}
            <NumberField
              id={valueId}
              className={`${input} mt-1 w-28`}
              value={question.value}
              onChange={(value) => onChange({ ...question, value })}
              data-testid="sum-value"
            />
          </label>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <label htmlFor={atLeastId} className="text-sm font-semibold">
            {t('calculator.atLeastDice')}
            <NumberField
              id={atLeastId}
              min={0}
              className={`${input} mt-1 w-24`}
              value={question.atLeast}
              onChange={(atLeast) => onChange({ ...question, atLeast })}
              data-testid="count-at-least"
            />
          </label>
          <label htmlFor={conditionId} className="flex-1 text-sm font-semibold">
            {t('calculator.showing')}
            <select
              id={conditionId}
              className={`${input} mt-1`}
              value={conditionValue(question.condition)}
              onChange={(event) =>
                onChange({
                  ...question,
                  condition: parseCondition(event.target.value),
                })
              }
              data-testid="count-condition"
            >
              {/* The condition asked about, even when the dice no longer have that face (the pool changed, or a link
                  asked): the answer is worked out for it, so the field shows it rather than some other face. */}
              {!offered.includes(conditionValue(question.condition)) && (
                <option value={conditionValue(question.condition)}>
                  {conditionText(question.condition)}
                </option>
              )}
              {symbols.map((symbol) => (
                <option key={symbol} value={`symbol:${symbol}`}>
                  {symbol}
                </option>
              ))}
              {numericFaces.flatMap((face) => [
                <option key={`equals:${face}`} value={`equals:${face}`}>
                  {t('calculator.faceEquals', { value: face })}
                </option>,
                <option key={`atLeast:${face}`} value={`atLeast:${face}`}>
                  {t('calculator.faceAtLeast', { value: face })}
                </option>,
                <option key={`atMost:${face}`} value={`atMost:${face}`}>
                  {t('calculator.faceAtMost', { value: face })}
                </option>,
              ])}
            </select>
          </label>
        </div>
      )}
    </div>
  );
}

/** A face condition in words: "★", "= 6", "≥ 5". */
function useConditionText() {
  const { t } = useI18n();
  return (condition: FaceCondition) =>
    condition.kind === 'symbol'
      ? condition.label
      : t(
          condition.kind === 'equals'
            ? 'calculator.faceEquals'
            : condition.kind === 'atLeast'
              ? 'calculator.faceAtLeast'
              : 'calculator.faceAtMost',
          { value: condition.value },
        );
}

/** The question in words: "sum at least 15", "at least 2 dice showing 6". */
export function useQuestionText() {
  const { t, tCount } = useI18n();
  const conditionText = useConditionText();
  return (question: Question) => {
    if (question.kind === 'sum')
      return t(`calculator.sumText.${question.comparison}`, {
        value: question.value,
      });
    const face = conditionText(question.condition);
    return tCount('calculator.countText', question.atLeast, { face });
  };
}

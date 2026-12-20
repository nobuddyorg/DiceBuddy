'use client';

import { useId, useMemo, useState } from 'react';

import { formatPool } from '@/engine/notation';
import {
  closestPools,
  REVERSE_MAX_DICE,
  type SumComparison,
} from '@/engine/reverse';
import { CopyLinkButton } from '@/components/palette/CopyLinkButton';
import { calculatorUrl, copyLink } from '@/components/palette/links';
import { usePageShortcut } from '@/components/palette/usePowerTools';
import { useI18n } from '@/i18n/useI18n';
import type { CalculatorLink } from '@/lib/deepLink';
import { formatPercent } from '@/lib/format';
import { useAppState } from '@/state/AppState';

import { Card } from '../ui/Card';
import { input } from '../ui/classes';
import { Figure, Formula, Inputs } from '../ui/Info';
import { Segmented } from '../ui/Segmented';
import { FewestDice, ReachableTotal } from './GoalTools';
import { useWideCalculator } from './wide/layout';
import { ReverseWide } from './wide/ReverseWide';
import { NumberField } from '../ui/NumberField';

/**
 * Works backwards: which standard dice give a condition about the target chance. With the odds lab, also the fewest
 * dice of one kind for it, and the total a pool reaches with the target chance.
 */
export function Reverse({ initial }: { initial?: CalculatorLink } = {}) {
  const { t, locale } = useI18n();
  const app = useAppState();
  const lab = app.settings.features.oddsLab;
  const valueId = useId();
  const targetId = useId();
  const sum = initial?.question?.kind === 'sum' ? initial.question : undefined;
  const [comparison, setComparison] = useState<SumComparison>(
    sum?.comparison ?? 'atLeast',
  );
  const [value, setValue] = useState(sum?.value ?? 15);
  const [target, setTarget] = useState(initial?.chance ?? 50);
  const [dieText, setDieText] = useState(initial?.die ?? 'd6');
  const [reach, setReach] = useState(initial?.dice[0] ?? '3d6');
  const condition = useMemo(() => ({ comparison, value }), [comparison, value]);
  const link: CalculatorLink = {
    tab: 'reverse',
    dice: lab ? [reach] : [],
    question: { kind: 'sum', comparison, value },
    chance: target,
    ...(lab ? { die: dieText } : {}),
  };
  // L copies a link to this search, as the button does.
  usePageShortcut('copyLink', () => void copyLink(calculatorUrl(link), t));
  const wide = useWideCalculator();
  const results = useMemo(
    () => closestPools(condition, target / 100),
    [condition, target],
  );
  const conditionText = t(`calculator.sumText.${comparison}`, { value });

  if (wide)
    return (
      <ReverseWide
        comparison={comparison}
        setComparison={setComparison}
        value={value}
        setValue={setValue}
        target={target}
        setTarget={setTarget}
        dieText={dieText}
        setDieText={setDieText}
        reach={reach}
        setReach={setReach}
        condition={condition}
        conditionText={conditionText}
        results={results}
        link={link}
      />
    );

  return (
    <div className="space-y-4" data-testid="reverse">
      <Card
        title={t('reverse.setup')}
        headingLevel={3}
        actions={<CopyLinkButton calculator={link} />}
      >
        <div className="flex flex-wrap items-end gap-3">
          <Segmented
            label={t('calculator.comparison')}
            options={(['exactly', 'atLeast', 'atMost'] as const).map((c) => ({
              value: c,
              label: t(`calculator.${c}`),
            }))}
            value={comparison}
            onChange={setComparison}
            testId="reverse-comparison"
          />
          <label htmlFor={valueId} className="text-sm font-semibold">
            {t('calculator.value')}
            <NumberField
              id={valueId}
              className={`${input} mt-1 w-24`}
              value={value}
              onChange={setValue}
              data-testid="reverse-value"
            />
          </label>
          <label htmlFor={targetId} className="text-sm font-semibold">
            {t('reverse.target')}
            <NumberField
              id={targetId}
              min={0}
              max={100}
              whole={false}
              className={`${input} mt-1 w-24`}
              value={target}
              onChange={setTarget}
              data-testid="reverse-target"
            />
          </label>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          {t('reverse.range', { max: REVERSE_MAX_DICE })}
        </p>
      </Card>
      <Card
        title={t('reverse.results', {
          condition: conditionText,
          target: formatPercent(target / 100, locale),
        })}
        headingLevel={3}
      >
        <ol className="space-y-2" data-testid="reverse-results">
          {results.map((candidate, index) => (
            <li
              key={formatPool(candidate.pool)}
              className="flex items-center gap-3"
            >
              <span className="w-6 text-right text-muted-foreground tabular">
                {index + 1}.
              </span>
              <div className="flex-1">
                <Figure
                  label={
                    <span className="font-mono text-base normal-case text-foreground">
                      {formatPool(candidate.pool)}
                    </span>
                  }
                  value={formatPercent(candidate.probability, locale)}
                  infoTitle={t('reverse.infoTitle', {
                    pool: formatPool(candidate.pool),
                  })}
                  info={
                    <>
                      <p>{t('explain.reverse')}</p>
                      <Formula>{'|P(condition) − target|'}</Formula>
                      <Inputs
                        rows={[
                          [t('explain.pool'), formatPool(candidate.pool)],
                          [t('reverse.condition'), conditionText],
                          [
                            t('explain.result'),
                            formatPercent(candidate.probability, locale),
                          ],
                          [
                            t('reverse.gap'),
                            formatPercent(
                              Math.abs(candidate.probability - target / 100),
                              locale,
                            ),
                          ],
                        ]}
                      />
                    </>
                  }
                />
              </div>
            </li>
          ))}
        </ol>
      </Card>
      {lab && (
        <>
          <FewestDice
            dieText={dieText}
            onDieText={setDieText}
            condition={condition}
            conditionText={conditionText}
            target={target / 100}
          />
          <ReachableTotal
            notation={reach}
            onNotation={setReach}
            comparison={comparison}
            target={target / 100}
          />
        </>
      )}
    </div>
  );
}

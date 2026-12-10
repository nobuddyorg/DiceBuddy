'use client';

import { useId, useMemo, useState } from 'react';

import { formatPool } from '@/engine/notation';
import {
  closestPools,
  REVERSE_MAX_DICE,
  type SumComparison,
} from '@/engine/reverse';
import { useI18n } from '@/i18n/useI18n';
import { formatPercent } from '@/lib/format';

import { Card } from '../ui/Card';
import { input } from '../ui/classes';
import { Figure, Formula, Inputs } from '../ui/Info';
import { Segmented } from '../ui/Segmented';

/** Works backwards: which standard dice give a condition about the target chance. */
export function Reverse() {
  const { t, locale } = useI18n();
  const valueId = useId();
  const targetId = useId();
  const [comparison, setComparison] = useState<SumComparison>('atLeast');
  const [value, setValue] = useState(15);
  const [target, setTarget] = useState(50);
  const condition = useMemo(() => ({ comparison, value }), [comparison, value]);
  const results = useMemo(
    () => closestPools(condition, target / 100),
    [condition, target],
  );
  const conditionText = t(`calculator.sumText.${comparison}`, { value });

  return (
    <div className="space-y-4" data-testid="reverse">
      <Card title={t('reverse.setup')} headingLevel={3}>
        <div className="flex flex-wrap items-end gap-3">
          <Segmented
            label={t('calculator.comparison')}
            options={(['exactly', 'atLeast', 'atMost'] as const).map((c) => ({
              value: c,
              label: t(`calculator.${c}`),
            }))}
            value={comparison}
            onChange={setComparison}
          />
          <label htmlFor={valueId} className="text-sm font-semibold">
            {t('calculator.value')}
            <input
              id={valueId}
              type="number"
              className={`${input} mt-1 w-24`}
              value={value}
              onChange={(event) =>
                setValue(Math.round(Number(event.target.value)) || 0)
              }
              data-testid="reverse-value"
            />
          </label>
          <label htmlFor={targetId} className="text-sm font-semibold">
            {t('reverse.target')}
            <input
              id={targetId}
              type="number"
              min={0}
              max={100}
              className={`${input} mt-1 w-24`}
              value={target}
              onChange={(event) =>
                setTarget(
                  Math.max(0, Math.min(100, Number(event.target.value) || 0)),
                )
              }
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
    </div>
  );
}

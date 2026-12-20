'use client';

import { useId, useMemo } from 'react';

import { SIGNIFICANCE } from '@/engine/chiSquare';
import type { Face } from '@/engine/dice';
import {
  repeatMinimumRolls,
  repeats,
  transitionMinimumRolls,
  transitions,
} from '@/engine/serial';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatPValue } from '@/lib/format';

import { Figure, Formula, Inputs } from '../ui/Info';

const muted = 'text-sm text-muted-foreground';

/**
 * Whether a roll depends on the one before: the same face again more or less often than any shuffle of the same
 * rolls gives, and whether a face favours a follower. The other tests count faces; these read their order.
 */
export function OrderOfRolls({
  faces,
  sequence,
}: {
  faces: readonly Face[];
  sequence: readonly number[];
}) {
  const { t, locale } = useI18n();
  const headingId = useId();
  const k = faces.length;
  const repeat = useMemo(() => repeats(sequence, k), [sequence, k]);
  const pairs = useMemo(() => transitions(sequence, k), [sequence, k]);
  const repeatNeeded = repeatMinimumRolls(k);
  const pairsNeeded = transitionMinimumRolls(k);
  const n = sequence.length;
  const expected = (value: number) => formatNumber(value, locale, 1);
  const p = (value: number) => `p = ${formatPValue(value, locale, 3)}`;

  const repeatVerdict =
    repeat && repeat.pValue < SIGNIFICANCE
      ? repeat.z > 0
        ? 'often'
        : 'rarely'
      : 'fine';
  const pairsVerdict =
    pairs && pairs.pValue < SIGNIFICANCE ? 'suspicious' : 'fine';

  return (
    <section
      className="space-y-4"
      aria-labelledby={headingId}
      data-testid="lab-order"
    >
      <div>
        <h4 id={headingId} className="text-sm font-semibold">
          {t('lab.order.title')}
        </h4>
        <p className={muted}>{t('lab.order.intro')}</p>
      </div>

      {n < repeatNeeded ? (
        <p className={muted} data-testid="lab-repeats-not-yet">
          {t('lab.order.repeats.notYet', { needed: repeatNeeded })}
        </p>
      ) : !repeat ? (
        <p className={muted}>{t('lab.order.oneFace')}</p>
      ) : (
        <div className="space-y-1">
          <Figure
            label={t('lab.order.repeats.label')}
            value={p(repeat.pValue)}
            infoTitle={t('lab.order.repeats.label')}
            testId="lab-repeats"
            info={
              <>
                <p>{t('lab.order.repeats.info')}</p>
                <Formula>
                  {'E[R] = Σ cᵢ(cᵢ − 1) / n;  z = (R − E[R]) / √Var(R)'}
                </Formula>
                <Inputs
                  rows={[
                    ['n', formatNumber(n, locale)],
                    [t('lab.order.repeats.observed'), String(repeat.observed)],
                    [t('lab.order.expected'), expected(repeat.expected)],
                    ['√Var(R)', formatNumber(repeat.sd, locale, 2)],
                    ['z', formatNumber(repeat.z, locale, 2)],
                    ['p', formatPValue(repeat.pValue, locale, 4)],
                  ]}
                />
              </>
            }
          />
          <p
            className={muted}
            data-testid="lab-repeats-summary"
            data-verdict={repeatVerdict}
          >
            {t(`lab.order.repeats.${repeatVerdict}`, {
              observed: repeat.observed,
              expected: expected(repeat.expected),
            })}
          </p>
        </div>
      )}

      {n < pairsNeeded ? (
        <p className={muted} data-testid="lab-pairs-not-yet">
          {t('lab.order.pairs.notYet', { needed: pairsNeeded, cells: k * k })}
        </p>
      ) : !pairs ? (
        <p className={muted}>{t('lab.order.oneFace')}</p>
      ) : (
        <div className="space-y-1">
          <Figure
            label={t('lab.order.pairs.label')}
            value={p(pairs.pValue)}
            infoTitle={t('lab.order.pairs.label')}
            testId="lab-pairs"
            info={
              <>
                <p>{t('lab.order.pairs.info')}</p>
                <Formula>
                  {
                    'χ² = Σ (Oᵢⱼ − Eᵢⱼ)² / Eᵢⱼ,  Eᵢⱼ = rᵢ · cⱼ / (n − 1);  df = (k − 1)²'
                  }
                </Formula>
                <Inputs
                  rows={[
                    ['n − 1', formatNumber(n - 1, locale)],
                    ['χ²', formatNumber(pairs.statistic, locale, 2)],
                    [t('bench.df'), String(pairs.degreesOfFreedom)],
                    ['p', formatPValue(pairs.pValue, locale, 4)],
                    [
                      t('lab.order.pairs.largest'),
                      `${String(faces[pairs.most.from])} → ${String(faces[pairs.most.to])}: ${pairs.most.observed} / ${expected(pairs.most.expected)}`,
                    ],
                  ]}
                />
              </>
            }
          />
          <p
            className={muted}
            data-testid="lab-pairs-summary"
            data-verdict={pairsVerdict}
          >
            {t(`lab.order.pairs.${pairsVerdict}`, {
              from: String(faces[pairs.most.from]),
              to: String(faces[pairs.most.to]),
              observed: pairs.most.observed,
              expected: expected(pairs.most.expected),
            })}
          </p>
        </div>
      )}
    </section>
  );
}

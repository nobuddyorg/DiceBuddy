'use client';

import { useId, useMemo } from 'react';

import {
  customDie,
  isNumericDie,
  poolModifier,
  withModifier,
  type Die,
} from '@/engine/dice';
import { fewestDice, reachableTotal } from '@/engine/goal';
import { formatPool } from '@/engine/notation';
import type { SumCondition } from '@/engine/reverse';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatPercent } from '@/lib/format';
import { useAppState } from '@/state/AppState';
import { cachedSumDistribution } from '@/state/rolls';

import { PoolBuilder } from '../roll/PoolBuilder';
import { Card } from '../ui/Card';
import { chipButton, input } from '../ui/classes';
import { Figure, Formula, Inputs } from '../ui/Info';
import { LabBadge } from './LabBadge';

const QUICK_DICE = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'];

const poolOf = (die: Die, count: number, modifier = 0) =>
  formatPool(withModifier({ entries: [{ die, count }] }, modifier));

/** The single die a text names (`d6`, `1d[0,1,2]`, `1{Red d20}`), with its modifier (`d6+2`), or why it names none. */
function useSingleDie(text: string): {
  die?: Die;
  modifier?: number;
  problem?: string;
} {
  const { t } = useI18n();
  const app = useAppState();
  const parsed = app.parse(text);
  if (!parsed.ok || parsed.pool.entries.length !== 1)
    return { problem: t('oddsLab.fewest.oneDie') };
  const [entry] = parsed.pool.entries;
  // A die taken away (-1d6) is no die to add more of.
  if (entry.count !== 1 || entry.negative)
    return { problem: t('oddsLab.fewest.oneDie') };
  if (!isNumericDie(entry.die)) return { problem: t('oddsLab.fewest.symbols') };
  return { die: entry.die, modifier: poolModifier(parsed.pool) };
}

/** Odds lab, Which dice?: the fewest dice of one kind for the condition and target chance set above. */
export function FewestDice({
  dieText,
  onDieText,
  condition,
  conditionText,
  target,
}: {
  dieText: string;
  onDieText: (text: string) => void;
  condition: SumCondition;
  conditionText: string;
  target: number;
}) {
  const { t, locale } = useI18n();
  const inputId = useId();
  const helpId = useId();
  const { die, modifier = 0, problem } = useSingleDie(dieText);
  // Keyed by the faces, all the search depends on: the parsed die is a new object on every render.
  const faces = die ? JSON.stringify(die.faces) : undefined;
  const result = useMemo(
    () =>
      faces === undefined
        ? undefined
        : fewestDice(
            customDie(JSON.parse(faces) as number[]),
            condition,
            target,
            undefined,
            modifier,
          ),
    [faces, condition, target, modifier],
  );
  const targetText = formatPercent(target, locale);
  const goal = t('oddsLab.fewest.for', {
    condition: conditionText,
    target: targetText,
  });
  const inputs = (rows: (readonly [string, string])[]) => (
    <Inputs
      rows={[
        [t('oddsLab.fewest.die'), die ? poolOf(die, 1, modifier) : dieText],
        [t('reverse.condition'), conditionText],
        [t('until.target'), targetText],
        ...rows,
      ]}
    />
  );
  const explanation = (rows: (readonly [string, string])[]) => (
    <>
      <p>{t('explain.fewest')}</p>
      <Formula>
        {'n = min { n : P(Σ₁ⁿ Xᵢ meets the condition) ≥ target }'}
      </Formula>
      {inputs(rows)}
    </>
  );

  return (
    <Card
      title={t('oddsLab.fewest.title')}
      headingLevel={3}
      testId="oddslab-fewest"
      actions={<LabBadge />}
    >
      <p className="mb-3 text-sm text-muted-foreground">{goal}</p>
      <label htmlFor={inputId} className="text-sm font-semibold">
        {t('oddsLab.fewest.die')}
      </label>
      <input
        id={inputId}
        className={`${input} mt-1 font-mono`}
        value={dieText}
        onChange={(event) => onDieText(event.target.value)}
        aria-describedby={helpId}
        autoComplete="off"
        spellCheck={false}
        data-testid="oddslab-fewest-die"
      />
      <p id={helpId} className="mt-1 text-xs text-muted-foreground">
        {t('oddsLab.fewest.dieHelp')}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {QUICK_DICE.map((quick) => (
          <button
            key={quick}
            type="button"
            className={chipButton}
            aria-pressed={dieText.trim().replace(/^1(?=d)/, '') === quick}
            onClick={() => onDieText(quick)}
          >
            {quick}
          </button>
        ))}
      </div>
      {problem && (
        <p
          className="mt-3 text-sm text-danger"
          data-testid="oddslab-fewest-problem"
        >
          {problem}
        </p>
      )}
      {die && result && (
        <div className="@container/lab mt-4 space-y-3">
          {result.found ? (
            <div className="grid grid-cols-2 gap-4 @md/lab:grid-cols-3">
              <Figure
                label={t('oddsLab.fewest.needed')}
                value={poolOf(die, result.dice, modifier)}
                infoTitle={t('oddsLab.fewest.needed')}
                large
                testId="oddslab-fewest-needed"
                info={explanation([
                  [t('oddsLab.fewest.needed'), String(result.dice)],
                  [
                    t('explain.result'),
                    formatPercent(result.probability, locale),
                  ],
                ])}
              />
              <Figure
                label={t('oddsLab.fewest.chance', {
                  pool: poolOf(die, result.dice, modifier),
                })}
                value={formatPercent(result.probability, locale)}
                infoTitle={t('oddsLab.fewest.chance', {
                  pool: poolOf(die, result.dice, modifier),
                })}
                testId="oddslab-fewest-chance"
                info={
                  <>
                    <p>{t('explain.calcSum')}</p>
                    <Formula>{'Σ P(X = x) over the asked range'}</Formula>
                    {inputs([
                      [t('explain.pool'), poolOf(die, result.dice, modifier)],
                      [
                        t('explain.result'),
                        formatPercent(result.probability, locale),
                      ],
                    ])}
                  </>
                }
              />
              {result.fewer !== undefined && (
                <Figure
                  label={t('oddsLab.fewest.fewer', {
                    pool: poolOf(die, result.dice - 1, modifier),
                  })}
                  value={formatPercent(result.fewer, locale)}
                  infoTitle={t('oddsLab.fewest.fewer', {
                    pool: poolOf(die, result.dice - 1, modifier),
                  })}
                  testId="oddslab-fewest-fewer"
                  info={
                    <>
                      <p>{t('explain.calcSum')}</p>
                      <Formula>{'Σ P(X = x) over the asked range'}</Formula>
                      {inputs([
                        [
                          t('explain.pool'),
                          poolOf(die, result.dice - 1, modifier),
                        ],
                        [
                          t('explain.result'),
                          formatPercent(result.fewer, locale),
                        ],
                      ])}
                    </>
                  }
                />
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <Figure
                label={t('oddsLab.fewest.needed')}
                value={t('oddsLab.fewest.none', {
                  cap: poolOf(die, result.cap, modifier),
                })}
                infoTitle={t('oddsLab.fewest.needed')}
                testId="oddslab-fewest-needed"
                info={explanation([
                  [t('oddsLab.fewest.needed'), `> ${result.cap}`],
                ])}
              />
              <Figure
                label={t('oddsLab.fewest.best', {
                  pool: poolOf(die, result.bestDice, modifier),
                })}
                value={formatPercent(result.best, locale)}
                infoTitle={t('oddsLab.fewest.best', {
                  pool: poolOf(die, result.bestDice, modifier),
                })}
                testId="oddslab-fewest-best"
                info={explanation([
                  [t('explain.pool'), poolOf(die, result.bestDice, modifier)],
                  [t('explain.result'), formatPercent(result.best, locale)],
                ])}
              />
            </div>
          )}
          <p
            className="text-sm text-muted-foreground"
            data-testid="oddslab-fewest-cap"
          >
            {t('oddsLab.fewest.cap', { cap: result.cap })}
          </p>
        </div>
      )}
    </Card>
  );
}

/** Odds lab, Which dice?: the total a pool reaches with the target chance set above. */
export function ReachableTotal({
  notation,
  onNotation,
  comparison,
  target,
}: {
  notation: string;
  onNotation: (notation: string) => void;
  comparison: SumCondition['comparison'];
  target: number;
}) {
  const { t, locale } = useI18n();
  const app = useAppState();
  const parsed = app.parse(notation);
  const pool =
    parsed.ok && parsed.pool.entries.length > 0 ? parsed.pool : undefined;
  const distribution = pool ? cachedSumDistribution(pool) : undefined;
  const direction = comparison === 'exactly' ? undefined : comparison;
  // One pass over the totals: cheap next to the distribution itself, which is cached.
  const reach =
    distribution && direction
      ? reachableTotal(distribution, direction, target)
      : undefined;
  const chance = formatPercent(target, locale);

  return (
    <Card
      title={t('oddsLab.reach.title')}
      headingLevel={3}
      testId="oddslab-reach"
      actions={<LabBadge />}
    >
      <PoolBuilder
        notation={notation}
        onChange={onNotation}
        testId="oddslab-reach-builder"
      />
      {pool && !distribution && (
        <p className="mt-3 text-sm text-danger">
          {t('calculator.symbolsNoSum')}
        </p>
      )}
      {distribution && !direction && (
        <p className="mt-3 text-sm text-muted-foreground">
          {t('oddsLab.reach.exactly')}
        </p>
      )}
      {pool && reach && direction && (
        <ReachFigures
          poolText={formatPool(pool)}
          direction={direction}
          chance={chance}
          total={reach.total}
          probability={reach.probability}
          next={reach.next}
          locale={locale}
        />
      )}
    </Card>
  );
}

function ReachFigures({
  poolText,
  direction,
  chance,
  total,
  probability,
  next,
  locale,
}: {
  poolText: string;
  direction: 'atLeast' | 'atMost';
  chance: string;
  total: number;
  probability: number;
  next: number;
  locale: string;
}) {
  const { t } = useI18n();
  const condition = t(`calculator.sumText.${direction}`, { value: total });
  const further = t(`calculator.sumText.${direction}`, {
    value: direction === 'atLeast' ? total + 1 : total - 1,
  });
  const info = (
    <>
      <p>{t('explain.reach')}</p>
      <Formula>
        {direction === 'atLeast'
          ? 'T = max { t : P(X ≥ t) ≥ target }'
          : 'T = min { t : P(X ≤ t) ≥ target }'}
      </Formula>
      <Inputs
        rows={[
          [t('explain.pool'), poolText],
          [t('until.target'), chance],
          [condition, formatPercent(probability, locale)],
          [further, formatPercent(next, locale)],
        ]}
      />
    </>
  );
  return (
    <div className="@container/lab mt-4">
      <div className="grid grid-cols-2 gap-4 @md/lab:grid-cols-3">
        <Figure
          label={t(`oddsLab.reach.${direction}`, { chance })}
          value={formatNumber(total, locale)}
          infoTitle={t('oddsLab.reach.infoTitle', { pool: poolText })}
          large
          testId="oddslab-reach-total"
          info={info}
        />
        <Figure
          label={t('oddsLab.reach.chance', { condition })}
          value={formatPercent(probability, locale)}
          infoTitle={t('oddsLab.reach.chance', { condition })}
          testId="oddslab-reach-chance"
          info={info}
        />
        <Figure
          label={t('oddsLab.reach.next')}
          value={formatPercent(next, locale)}
          infoTitle={t('oddsLab.reach.next')}
          testId="oddslab-reach-next"
          info={
            <>
              <p>{t('explain.reach')}</p>
              <Inputs
                rows={[
                  [t('explain.pool'), poolText],
                  [further, formatPercent(next, locale)],
                ]}
              />
            </>
          }
        />
      </div>
    </div>
  );
}

'use client';

import { useId, useMemo } from 'react';

import { customDie, isNumericDie, type Die } from '@/engine/dice';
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

const poolOf = (die: Die, count: number) =>
  formatPool({ entries: [{ die, count }] });

/** The single die a text names (`d6`, `1d[0,1,2]`, `1{Red d20}`), or why it names none. */
function useSingleDie(text: string): { die?: Die; problem?: string } {
  const { t } = useI18n();
  const app = useAppState();
  const parsed = app.parse(text);
  if (!parsed.ok || parsed.pool.entries.length !== 1)
    return { problem: t('lab.fewest.oneDie') };
  const [entry] = parsed.pool.entries;
  if (entry.count !== 1) return { problem: t('lab.fewest.oneDie') };
  if (!isNumericDie(entry.die)) return { problem: t('lab.fewest.symbols') };
  return { die: entry.die };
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
  const { die, problem } = useSingleDie(dieText);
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
          ),
    [faces, condition, target],
  );
  const targetText = formatPercent(target, locale);
  const goal = t('lab.fewest.for', {
    condition: conditionText,
    target: targetText,
  });
  const inputs = (rows: (readonly [string, string])[]) => (
    <Inputs
      rows={[
        [t('lab.fewest.die'), die ? poolOf(die, 1) : dieText],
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
      title={t('lab.fewest.title')}
      headingLevel={3}
      testId="lab-fewest"
      actions={<LabBadge />}
    >
      <p className="mb-3 text-sm text-muted-foreground">{goal}</p>
      <label htmlFor={inputId} className="text-sm font-semibold">
        {t('lab.fewest.die')}
      </label>
      <input
        id={inputId}
        className={`${input} mt-1 font-mono`}
        value={dieText}
        onChange={(event) => onDieText(event.target.value)}
        aria-describedby={helpId}
        autoComplete="off"
        spellCheck={false}
        data-testid="lab-fewest-die"
      />
      <p id={helpId} className="mt-1 text-xs text-muted-foreground">
        {t('lab.fewest.dieHelp')}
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
          data-testid="lab-fewest-problem"
        >
          {problem}
        </p>
      )}
      {die && result && (
        <div className="mt-4 space-y-3">
          {result.found ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Figure
                label={t('lab.fewest.needed')}
                value={poolOf(die, result.dice)}
                infoTitle={t('lab.fewest.needed')}
                large
                testId="lab-fewest-needed"
                info={explanation([
                  [t('lab.fewest.needed'), String(result.dice)],
                  [
                    t('explain.result'),
                    formatPercent(result.probability, locale),
                  ],
                ])}
              />
              <Figure
                label={t('lab.fewest.chance', {
                  pool: poolOf(die, result.dice),
                })}
                value={formatPercent(result.probability, locale)}
                infoTitle={t('lab.fewest.chance', {
                  pool: poolOf(die, result.dice),
                })}
                testId="lab-fewest-chance"
                info={
                  <>
                    <p>{t('explain.calcSum')}</p>
                    <Formula>{'Σ P(X = x) over the asked range'}</Formula>
                    {inputs([
                      [t('explain.pool'), poolOf(die, result.dice)],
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
                  label={t('lab.fewest.fewer', {
                    pool: poolOf(die, result.dice - 1),
                  })}
                  value={formatPercent(result.fewer, locale)}
                  infoTitle={t('lab.fewest.fewer', {
                    pool: poolOf(die, result.dice - 1),
                  })}
                  testId="lab-fewest-fewer"
                  info={
                    <>
                      <p>{t('explain.calcSum')}</p>
                      <Formula>{'Σ P(X = x) over the asked range'}</Formula>
                      {inputs([
                        [t('explain.pool'), poolOf(die, result.dice - 1)],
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
                label={t('lab.fewest.needed')}
                value={t('lab.fewest.none', { cap: poolOf(die, result.cap) })}
                infoTitle={t('lab.fewest.needed')}
                testId="lab-fewest-needed"
                info={explanation([
                  [t('lab.fewest.needed'), `> ${result.cap}`],
                ])}
              />
              <Figure
                label={t('lab.fewest.best', {
                  pool: poolOf(die, result.bestDice),
                })}
                value={formatPercent(result.best, locale)}
                infoTitle={t('lab.fewest.best', {
                  pool: poolOf(die, result.bestDice),
                })}
                testId="lab-fewest-best"
                info={explanation([
                  [t('explain.pool'), poolOf(die, result.bestDice)],
                  [t('explain.result'), formatPercent(result.best, locale)],
                ])}
              />
            </div>
          )}
          <p
            className="text-sm text-muted-foreground"
            data-testid="lab-fewest-cap"
          >
            {t('lab.fewest.cap', { cap: result.cap })}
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
      title={t('lab.reach.title')}
      headingLevel={3}
      testId="lab-reach"
      actions={<LabBadge />}
    >
      <PoolBuilder
        notation={notation}
        onChange={onNotation}
        testId="lab-reach-builder"
      />
      {pool && !distribution && (
        <p className="mt-3 text-sm text-danger">
          {t('calculator.symbolsNoSum')}
        </p>
      )}
      {distribution && !direction && (
        <p className="mt-3 text-sm text-muted-foreground">
          {t('lab.reach.exactly')}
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
    <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
      <Figure
        label={t(`lab.reach.${direction}`, { chance })}
        value={formatNumber(total, locale)}
        infoTitle={t('lab.reach.infoTitle', { pool: poolText })}
        large
        testId="lab-reach-total"
        info={info}
      />
      <Figure
        label={t('lab.reach.chance', { condition })}
        value={formatPercent(probability, locale)}
        infoTitle={t('lab.reach.chance', { condition })}
        testId="lab-reach-chance"
        info={info}
      />
      <Figure
        label={t('lab.reach.next')}
        value={formatPercent(next, locale)}
        infoTitle={t('lab.reach.next')}
        testId="lab-reach-next"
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
  );
}

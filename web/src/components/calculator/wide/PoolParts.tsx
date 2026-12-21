'use client';

import { useState } from 'react';

import {
  diceCount,
  formatModifier,
  isStandardDie,
  MAX_DICE,
  normalizePool,
  poolModifier,
  standardDie,
  withModifier,
  type Die,
  type Pool,
} from '@/engine/dice';
import { dieNotation, formatPool } from '@/engine/notation';
import { useI18n } from '@/i18n/useI18n';
import { useAppState } from '@/state/AppState';
import { namedDie } from '@/state/collection';

import { quietButton } from '../../ui/classes';

import {
  addDie,
  CustomDieDialog,
  QUICK_SIDES,
  useNotationMessage,
} from '../../roll/PoolBuilder';

/** An outline per die, as on the dice themselves: the picker's buttons read at a glance, without the number. */
const SHAPES: Record<number, readonly [string, string]> = {
  4: ['M12 3 L21.5 19.5 H2.5 Z', ''],
  6: ['M5 4 H19 Q20 4 20 5 V19 Q20 20 19 20 H5 Q4 20 4 19 V5 Q4 4 5 4 Z', ''],
  8: ['M12 2 L21 12 L12 22 L3 12 Z', 'M3 12 H21'],
  10: ['M12 2 L21 10 L12 22 L3 10 Z', 'M3 10 L12 14 L21 10 M12 14 V22'],
  12: [
    'M12 2 L21.5 9 L18 20.5 H6 L2.5 9 Z',
    'M12 6.5 L16.5 10 L14.8 15.5 H9.2 L7.5 10 Z',
  ],
  20: ['M12 2 L21 7 V17 L12 22 L3 17 V7 Z', 'M12 6 L17.5 15.5 H6.5 Z'],
  100: ['M12 3 A9 9 0 1 1 11.99 3 Z', 'M8 15 L16 9'],
};

export function DieShape({ sides }: { sides: number }) {
  const [outline, detail] = SHAPES[sides] ?? SHAPES[6];
  return (
    <svg
      aria-hidden="true"
      className="shrink-0"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={outline} />
      {detail && <path d={detail} />}
    </svg>
  );
}

/** What a notation reads as: the pool, or an empty one while it is being typed. */
function usePool(notation: string) {
  const app = useAppState();
  const parsed = app.parse(notation);
  return { parsed, pool: parsed.ok ? parsed.pool : { entries: [] } };
}

/**
 * The pool's notation as a field inside the question's sentence: as wide as what it holds, so the sentence reads on
 * around it. Its count or its problem stands under the sentence (PoolMessage), tied to it by `aria-describedby`.
 */
export function PoolField({
  notation,
  onChange,
  testId,
  label,
  letter,
  active,
  onFocus,
}: {
  notation: string;
  onChange: (notation: string) => void;
  testId: string;
  label: string;
  /** Shown inside the field when several pools are compared. */
  letter?: string;
  active: boolean;
  onFocus: () => void;
}) {
  const app = useAppState();
  const valid = app.parse(notation).ok;
  return (
    <span className="relative inline-flex items-center">
      {letter && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 text-xs font-extrabold text-muted-foreground"
        >
          {letter}
        </span>
      )}
      <input
        className={`h-12 rounded-xl border-2 font-mono text-2xl font-bold text-foreground transition-[border-color,background-color] focus-visible:border-foreground ${letter ? 'pl-7' : 'pl-3'} pr-3 ${
          valid
            ? active
              ? 'border-foreground bg-card'
              : 'border-control-border bg-muted'
            : 'border-danger bg-card'
        }`}
        style={{
          width: `calc(${Math.max(4, notation.length + 1)}ch + ${letter ? '2.75rem' : '2rem'})`,
        }}
        value={notation}
        onChange={(event) => onChange(event.target.value)}
        onFocus={onFocus}
        aria-label={label}
        aria-invalid={!valid}
        aria-describedby={`${testId}-message`}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        placeholder="2d6+2d20"
        data-testid={`${testId}-input`}
      />
    </span>
  );
}

/** How many dice a pool field holds, or why it reads as no pool: under the sentence, one per pool. */
export function PoolMessage({
  notation,
  testId,
  letter,
}: {
  notation: string;
  testId: string;
  letter?: string;
}) {
  const { tCount } = useI18n();
  const message = useNotationMessage();
  const { parsed, pool } = usePool(notation);
  return (
    <span className="inline-flex items-baseline gap-1.5 text-sm">
      {letter && (
        <span className="font-bold text-foreground" aria-hidden="true">
          {letter}
        </span>
      )}
      <span
        id={`${testId}-message`}
        className={parsed.ok ? 'text-muted-foreground' : 'text-danger'}
        role={parsed.ok ? undefined : 'alert'}
        data-testid={`${testId}-message`}
      >
        {parsed.ok
          ? tCount('builder.diceCount', diceCount(pool))
          : message(parsed.error)}
      </span>
    </span>
  );
}

/**
 * The strip under the sentence that fills the pool being edited: a button per die with how many are in it (the badge
 * takes one away), named dice, a custom die, the other dice and the modifier as chips, and Clear.
 */
export function PoolPicker({
  notation,
  onChange,
  testId,
  poolName,
  label,
  extra,
  compact = false,
  className = 'px-5 py-3',
}: {
  notation: string;
  onChange: (notation: string) => void;
  testId: string;
  /** "the pool", or "pool B" while several are compared. */
  poolName?: string;
  /** The strip's label, in place of "Dice for {pool}". */
  label?: string;
  /** More buttons at the end of the strip (compare another pool). */
  extra?: React.ReactNode;
  /**
   * The Roll page's dock: the dice share one row and the label is left to screen readers. Custom die and Clear stand
   * with the notation instead (CustomDieButton, and a clear button in the field), so the strip stays one row high.
   */
  compact?: boolean;
  className?: string;
}) {
  const { t } = useI18n();
  const app = useAppState();
  const [customOpen, setCustomOpen] = useState(false);
  const { parsed, pool } = usePool(notation);
  const setPool = (next: Pool) => onChange(formatPool(next));
  const add = (die: Die) => {
    const typed = notation.trim();
    if (parsed.ok || typed === '') setPool(addDie(pool, die));
    else onChange(`${typed}+1${dieNotation(die)}`);
  };
  // One die fewer of the kind added, or of the kind taken away (the d4 of 1d20-1d4): they are separate entries.
  const removeOne = (die: Die, negative = false) =>
    setPool(
      normalizePool({
        ...pool,
        entries: pool.entries.map((entry) =>
          entry.die.id === die.id && (entry.negative ?? false) === negative
            ? { ...entry, count: entry.count - 1 }
            : entry,
        ),
      }),
    );
  const full = diceCount(pool) >= MAX_DICE;
  const usableNamed = app.settings.features.diceWorkshop
    ? app.namedDice.filter((die) => !die.jailed)
    : [];
  const quickIds = new Set(QUICK_SIDES.map((sides) => `d${sides}`));
  // Dice without a button of their own (a d7, a custom or named die, any die taken away): a chip each, its − takes one
  // away.
  const others = pool.entries.filter(
    (entry) =>
      entry.negative ||
      !(isStandardDie(entry.die) && quickIds.has(entry.die.id)),
  );
  const chip =
    'press relative inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50';
  // The same button, centred in a share of the row and with less padding (not added to `chip`: two paddings clash).
  const compactChip =
    'press relative inline-flex min-h-10 w-full items-center justify-center gap-1 rounded-lg border px-1 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50';

  const quickDice = QUICK_SIDES.map((sides) => {
    const count =
      pool.entries.find(
        (entry) => entry.die.id === `d${sides}` && !entry.negative,
      )?.count ?? 0;
    return (
      <span key={sides} className="relative inline-flex">
        <button
          type="button"
          className={`${compact ? compactChip : chip} ${count ? 'border-foreground bg-muted' : 'border-control-border bg-card hover:bg-muted'}`}
          disabled={full}
          onClick={() => add(standardDie(sides))}
          aria-label={t('builder.addDie', { die: `d${sides}` })}
          data-testid={`${testId}-add-d${sides}`}
        >
          <DieShape sides={sides} />d{sides}
        </button>
        {count > 0 && (
          <button
            type="button"
            className={`absolute -top-2 ${compact ? 'z-10 -right-1' : '-right-2'} inline-flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-card bg-foreground px-1 text-xs font-extrabold text-background tabular`}
            onClick={() => removeOne(standardDie(sides))}
            aria-label={t('builder.removeDieCount', {
              die: `d${sides}`,
              count,
            })}
            data-testid={`${testId}-remove-d${sides}`}
          >
            {count}
          </button>
        )}
      </span>
    );
  });

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <span
        className={
          compact
            ? 'sr-only'
            : 'mr-1 text-xs font-semibold text-muted-foreground'
        }
      >
        {label ?? t('calculator.addTo', { pool: poolName ?? '' })}
      </span>
      <div
        className={compact ? 'flex w-full flex-wrap gap-2' : 'contents'}
        role="group"
        aria-label={t('builder.addDice')}
      >
        {compact ? (
          // Each die grows from its own width, so a die's outline never squeezes; one row from the narrowest dock up.
          // The gap is narrow, so a count badge keeps within it and stays above the next die (a whole 24 px target).
          <div className="flex w-full gap-1 [&>*]:flex-1">{quickDice}</div>
        ) : (
          quickDice
        )}
        {usableNamed.map((record) => (
          <button
            key={record.id}
            type="button"
            className={`${chip} border-control-border bg-card hover:bg-muted [overflow-wrap:anywhere]`}
            disabled={full}
            onClick={() => add(namedDie(record))}
            aria-label={t('builder.addDie', { die: record.name })}
          >
            <span
              className="inline-block h-3 w-3 rounded-full border border-control-border"
              style={{ background: record.colour }}
              aria-hidden="true"
            />
            {record.name}
          </button>
        ))}
      </div>
      {(others.length > 0 || poolModifier(pool) !== 0) && (
        <ul className="contents" aria-label={t('builder.inPool')}>
          {others.map((entry) => (
            <li
              key={`${entry.negative ? '-' : ''}${entry.die.id}`}
              className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-foreground bg-muted pl-3 font-mono text-sm font-bold"
            >
              {entry.negative ? '−' : ''}
              {entry.count}
              {dieNotation(entry.die)}
              <button
                type="button"
                className="press inline-flex h-10 min-w-10 items-center justify-center rounded-lg text-base hover:bg-card"
                aria-label={t('builder.removeDie', {
                  die: `${entry.negative ? '−' : ''}${dieNotation(entry.die)}`,
                })}
                onClick={() => removeOne(entry.die, entry.negative)}
              >
                −
              </button>
            </li>
          ))}
          {poolModifier(pool) !== 0 && (
            <li
              className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-foreground bg-muted pl-3 font-mono text-sm font-bold"
              data-testid={`${testId}-modifier`}
            >
              {formatModifier(poolModifier(pool))}
              <button
                type="button"
                className="press inline-flex h-10 min-w-10 items-center justify-center rounded-lg text-base hover:bg-card"
                aria-label={t('builder.removeModifier', {
                  modifier: formatModifier(poolModifier(pool)),
                })}
                onClick={() => setPool(withModifier(pool, 0))}
              >
                −
              </button>
            </li>
          )}
        </ul>
      )}
      {!compact && (
        <PickerTools
          pool={pool}
          onChange={onChange}
          testId={testId}
          full={full}
          chip={chip}
          onCustom={() => setCustomOpen(true)}
        />
      )}
      {extra && (
        <>
          <span className="flex-1" />
          {extra}
        </>
      )}
      <CustomDieDialog
        open={customOpen}
        onClose={() => setCustomOpen(false)}
        onAdd={(die, count) => setPool(addDie(pool, die, count))}
      />
    </div>
  );
}

/** The divider, Custom die and Clear at the end of the strip. */
function PickerTools({
  pool,
  onChange,
  testId,
  full,
  chip,
  onCustom,
}: {
  pool: Pool;
  onChange: (notation: string) => void;
  testId: string;
  full: boolean;
  chip: string;
  onCustom: () => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <span aria-hidden="true" className="mx-1 h-6 w-px bg-border" />
      <button
        type="button"
        className={`${chip} border-control-border bg-card hover:bg-muted`}
        onClick={onCustom}
        disabled={full}
        data-testid={`${testId}-custom`}
      >
        {t('builder.custom')}
      </button>
      {pool.entries.length > 0 && (
        <button
          type="button"
          className={`${chip} border-control-border bg-card hover:bg-muted`}
          onClick={() => onChange('')}
          data-testid={`${testId}-clear`}
        >
          {t('builder.clear')}
        </button>
      )}
    </>
  );
}

/**
 * Custom die as a quiet button, for a picker in its compact form: it stands beside the notation, as Copy link does,
 * rather than taking a row of the strip.
 */
export function CustomDieButton({
  notation,
  onChange,
  testId,
}: {
  notation: string;
  onChange: (notation: string) => void;
  testId: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const { pool } = usePool(notation);
  return (
    <>
      <button
        type="button"
        className={`${quietButton} -my-2 px-2 text-muted-foreground hover:text-foreground`}
        onClick={() => setOpen(true)}
        disabled={diceCount(pool) >= MAX_DICE}
        data-testid={`${testId}-custom`}
      >
        {t('builder.custom')}
      </button>
      <CustomDieDialog
        open={open}
        onClose={() => setOpen(false)}
        onAdd={(die, count) => onChange(formatPool(addDie(pool, die, count)))}
      />
    </>
  );
}

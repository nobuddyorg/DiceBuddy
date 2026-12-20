'use client';

import { useId } from 'react';

import {
  PoolMessage,
  PoolPicker,
} from '@/components/calculator/wide/PoolParts';
import { Icon } from '@/components/shell/Icon';
import { diceCount } from '@/engine/dice';
import { formatPool } from '@/engine/notation';
import { useI18n } from '@/i18n/useI18n';
import { useAppState } from '@/state/AppState';

import { primaryButton } from '../../ui/classes';

/**
 * The dock at the foot of the tray on a wide screen: the notation to type, a button per die with how many are in the
 * pool (its badge takes one away), and the Roll button at the end, with what it will roll and its key. While real dice
 * are entered by hand the button gives way and the entry form follows under the dock.
 */
export function RollDock({
  notation,
  onChange,
  actions,
  below,
  onRoll,
  canRoll,
  showRoll,
}: {
  notation: string;
  onChange: (notation: string) => void;
  /** Copy link and the game master's button, at the end of the notation's row. */
  actions?: React.ReactNode;
  /** Under the picker: saving the pool as a set. */
  below?: React.ReactNode;
  onRoll: () => void;
  canRoll: boolean;
  showRoll: boolean;
}) {
  const { t } = useI18n();
  const app = useAppState();
  const inputId = useId();
  const parsed = app.parse(notation);
  const next =
    parsed.ok && diceCount(parsed.pool) > 0 ? formatPool(parsed.pool) : '';
  return (
    <div
      className={`grid overflow-hidden rounded-[var(--radius-card)] border border-border bg-card shadow-[var(--card-shadow)] ${showRoll ? 'grid-cols-[minmax(0,1fr)_15rem]' : ''}`}
      data-testid="pool-card"
    >
      <div className="min-w-0" data-testid="pool-builder">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-5 py-3">
          <label htmlFor={inputId} className="text-sm font-semibold">
            {t('builder.notation')}
          </label>
          <input
            id={inputId}
            className={`h-11 min-w-48 flex-1 rounded-lg border-2 bg-card px-3 font-mono text-lg font-bold text-foreground transition-[border-color] focus-visible:border-foreground ${parsed.ok ? 'border-control-border' : 'border-danger'}`}
            value={notation}
            onChange={(event) => onChange(event.target.value)}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="2d6+2d20"
            aria-invalid={!parsed.ok}
            aria-describedby="pool-builder-message"
            data-testid="pool-builder-input"
          />
          <PoolMessage notation={notation} testId="pool-builder" />
          {actions}
        </div>
        <PoolPicker
          notation={notation}
          onChange={onChange}
          testId="pool-builder"
          label={t('builder.addDice')}
          className="px-5 py-4"
        />
        {below && <div className="px-5 pb-4 [&>*]:mt-0">{below}</div>}
      </div>
      {showRoll && (
        // The button says Roll and nothing else; what it will roll and its key stand on it, tied to it as its description.
        <div className="relative">
          <button
            type="button"
            className={`${primaryButton} roll-button absolute inset-0 flex-col rounded-none px-4 pb-16 tracking-tight`}
            onClick={onRoll}
            disabled={!canRoll}
            aria-describedby={canRoll ? `${inputId}-next` : undefined}
            data-testid="roll-button"
          >
            <span className="inline-flex items-center gap-2.5 text-3xl font-bold">
              <Icon name="roll" className="h-8 w-8" />
              {t('roll.roll')}
            </span>
          </button>
          {canRoll && (
            <div
              id={`${inputId}-next`}
              className="pointer-events-none absolute inset-x-0 top-1/2 flex translate-y-1 flex-col items-center gap-1.5 px-4 text-accent-foreground"
            >
              <span className="max-w-full truncate font-mono text-sm font-semibold">
                {next}
              </span>
              <kbd className="rounded-md border border-current/40 px-1.5 font-sans text-xs font-semibold">
                {t('shortcuts.space')}
              </kbd>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

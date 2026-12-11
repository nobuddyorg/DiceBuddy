'use client';

import Link from 'next/link';
import { primaryButton, secondaryButton } from '@/components/ui/classes';
import { useI18n } from '@/i18n/useI18n';

import { formatTurn, pass, running, turnStatus } from './clock';
import { useTurnClock } from './useTurnClock';

/**
 * The turn clock in table mode: whose turn, their time and the round, with the tap that passes the turn; the whole
 * timer is one link away. Without a game, just that link.
 */
export function TurnClockStrip() {
  const { t } = useI18n();
  const { state, now, change, said, sayTurn } = useTurnClock();
  if (!state)
    return (
      <Link
        href="/timer/"
        className={secondaryButton}
        data-testid="table-timer-link"
      >
        {t('timer.open')}
      </Link>
    );
  const status = turnStatus(state, now);
  const player = state.players[state.current];
  const passTurn = () => {
    const changed = change(pass);
    if (changed) sayTurn(changed);
  };
  return (
    <div
      className="flex flex-wrap items-center gap-2 rounded-lg border-2 px-3 py-1"
      style={{ borderColor: player.colour }}
      data-phase={status.phase}
      data-testid="table-timer"
    >
      <span className="font-semibold" data-testid="table-timer-current">
        {player.name}
      </span>
      <span
        className="text-xl font-bold tabular"
        data-testid="table-timer-turn"
      >
        {formatTurn(status)}
      </span>
      <span className="text-sm text-muted-foreground">
        {running(state)
          ? t('timer.round', { round: state.round })
          : t('timer.paused')}
      </span>
      <button
        type="button"
        className={primaryButton}
        onClick={passTurn}
        data-testid="table-timer-pass"
      >
        {t('timer.pass')}
      </button>
      <Link href="/timer/" className={secondaryButton}>
        {t('timer.open')}
      </Link>
      <span aria-live="polite" className="sr-only">
        {said}
      </span>
    </div>
  );
}

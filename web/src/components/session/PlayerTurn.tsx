'use client';

import { useI18n } from '@/i18n/useI18n';
import { useAppState } from '@/state/AppState';

import { panel } from '../ui/classes';

/** Whose turn it is: the next roll is attributed to this player. Only shown once a session has players. */
export function PlayerTurn() {
  const { t } = useI18n();
  const app = useAppState();
  if (app.players.length === 0) return null;
  return (
    <fieldset className={`${panel} py-3`} data-testid="player-turn">
      <legend className="sr-only">{t('players.turn')}</legend>
      <div className="mb-2 text-sm font-semibold">
        {app.session?.passAndPlay
          ? t('players.passAndPlayTurn')
          : t('players.turn')}
      </div>
      <div className="flex flex-wrap gap-2">
        {app.players.map((player) => (
          <label
            key={player.id}
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border [overflow-wrap:anywhere] border-control-border px-3 text-sm font-semibold transition-colors hover:bg-muted has-[:checked]:border-foreground has-[:checked]:bg-foreground has-[:checked]:text-background has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent"
          >
            <input
              type="radio"
              name="active-player"
              className="sr-only"
              checked={app.activePlayer?.id === player.id}
              onChange={() => void app.setActivePlayer(player.id)}
            />
            <PlayerBadge colour={player.colour} name={player.name} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function PlayerBadge({
  colour,
  name,
}: {
  colour: string;
  name: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className="flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-white"
        style={{ background: colour }}
        aria-hidden="true"
      >
        {name.slice(0, 1).toUpperCase()}
      </span>
      {name}
    </span>
  );
}

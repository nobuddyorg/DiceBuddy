'use client';

import Link from 'next/link';
import { useId, useState } from 'react';

import { useI18n } from '@/i18n/useI18n';
import { useAppState } from '@/state/AppState';

import {
  inlineButton,
  inlineForm,
  inlineInput,
  quietButton,
  secondaryButton,
} from '../ui/classes';
import { Switch } from '../ui/Switch';
import { PlayerBadge } from './PlayerTurn';

/** The session's players, and pass-and-play: after each roll the turn moves to the next player. */
export function PlayersPanel() {
  const { t } = useI18n();
  const app = useAppState();
  const [name, setName] = useState('');
  const nameId = useId();
  return (
    <div className="space-y-3" data-testid="players-panel">
      {app.players.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('players.none')}</p>
      ) : (
        <ul className="space-y-1">
          {app.players.map((player) => (
            <li
              key={player.id}
              className="flex items-center justify-between gap-2"
            >
              <PlayerBadge colour={player.colour} name={player.name} />
              <button
                type="button"
                className={quietButton}
                onClick={() => void app.removePlayer(player.id)}
                aria-label={t('players.remove', { name: player.name })}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className={inlineForm}
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) return;
          void app.addPlayer(name);
          setName('');
        }}
      >
        <label htmlFor={nameId} className="sr-only">
          {t('players.name')}
        </label>
        <input
          id={nameId}
          className={inlineInput}
          placeholder={t('players.name')}
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={30}
          data-testid="player-name"
        />
        <button
          type="submit"
          className={inlineButton}
          disabled={!name.trim()}
          data-testid="player-add"
        >
          {t('players.add')}
        </button>
      </form>
      {app.settings.features.startPlayer && app.players.length > 1 && (
        <Link
          href="/pick/"
          className={secondaryButton}
          data-testid="players-pick-link"
        >
          {t('pick.open')}
        </Link>
      )}
      {app.session && app.players.length > 1 && (
        <Switch
          label={t('players.passAndPlay')}
          description={t('players.passAndPlayHelp')}
          checked={app.session.passAndPlay}
          onChange={(checked) =>
            app.session &&
            void app.updateSession({ ...app.session, passAndPlay: checked })
          }
          testId="pass-and-play"
        />
      )}
    </div>
  );
}

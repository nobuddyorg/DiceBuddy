'use client';

import Link from 'next/link';

import { formatPool } from '@/engine/notation';
import { useI18n } from '@/i18n/useI18n';
import { useAppState } from '@/state/AppState';
import { rollOrigin } from '@/state/rolls';

import { RollFaces } from '../roll/RollFaces';
import { quietButton, secondaryButton } from '../ui/classes';

/** Every roll of the session, newest first, with who rolled, the faces and how it was rolled. */
export function RollLog({
  goRoll = true,
  forTable = false,
}: {
  /** The empty log's way to the Roll page; left out on the Roll page itself. */
  goRoll?: boolean;
  /** Shown where the whole table sees it (beside Roll's tray): the game master's quiet marker stays off. */
  forTable?: boolean;
}) {
  const { t } = useI18n();
  const app = useAppState();
  const time = new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const rolls = [...app.rolls].reverse();
  // An empty log says where rolls come from, and takes you there.
  if (rolls.length === 0)
    return (
      <div className="space-y-3" data-testid="roll-log-empty">
        <p className="text-sm text-muted-foreground">
          {t('session.noRollsHint')}
        </p>
        {goRoll && (
          <Link href="/" className={secondaryButton} data-testid="roll-log-go">
            {t('session.goRoll')}
          </Link>
        )}
      </div>
    );
  return (
    <ol
      className="max-h-96 divide-y divide-border overflow-auto"
      data-testid="roll-log"
      aria-label={t('session.log')}
    >
      {rolls.map((roll, index) => {
        const player = app.players.find((p) => p.id === roll.playerId);
        const hidden = roll.hidden && !app.revealed.has(roll.id);
        return (
          <li
            key={roll.id}
            className="flex items-center gap-3 py-2 text-sm"
            data-testid="log-entry"
          >
            <span className="w-8 text-right text-muted-foreground tabular">
              #{rolls.length - index}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2">
                <span className="font-mono font-semibold">
                  {formatPool(roll.pool)}
                </span>
                {hidden ? (
                  <button
                    type="button"
                    className="font-semibold text-accent underline"
                    onClick={() => app.reveal(roll.id)}
                  >
                    {t('roll.tapToReveal')}
                  </button>
                ) : (
                  <RollFaces roll={roll} />
                )}
              </div>
              <div className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                <span>{time.format(roll.time)}</span>
                {player && <span>{player.name}</span>}
                <span>{t(`source.${rollOrigin(roll)}`)}</span>
                {roll.hidden && <span>{t('roll.hiddenBadge')}</span>}
                {/* Only the game master's own view marks a steered roll, and quietly. */}
                {roll.cheat &&
                  app.settings.features.gameMaster &&
                  !forTable && (
                    <span data-testid="cheat-marker">
                      <span aria-hidden="true">◦</span>
                      <span className="sr-only">
                        {t('gm.markerLabel', {
                          how: t(`gm.marker.${roll.cheat}`),
                        })}
                      </span>
                    </span>
                  )}
              </div>
            </div>
            <button
              type="button"
              className={`${quietButton} px-2`}
              onClick={() => void app.deleteRoll(roll.id)}
              aria-label={t('session.deleteRoll', {
                number: rolls.length - index,
              })}
            >
              ✕
            </button>
          </li>
        );
      })}
    </ol>
  );
}

'use client';

import Link from 'next/link';
import { useId, useState } from 'react';

import {
  primaryButton,
  secondaryButton,
  shortInput,
} from '@/components/ui/classes';
import { Segmented } from '@/components/ui/Segmented';
import { Switch } from '@/components/ui/Switch';
import { useI18n } from '@/i18n/useI18n';
import { useReducedMotion } from '@/lib/useMotion';
import { toasts } from '@/lib/toasts';
import { useWakeLock } from '@/lib/useWakeLock';
import { useAppState } from '@/state/AppState';
import { colourFor } from '@/state/players';

import {
  canUndo,
  formatDuration,
  formatTurn,
  LIMITS,
  MAX_CLOCK_PLAYERS,
  nextRound,
  pass,
  pause,
  playerTime,
  resume,
  running,
  turnStatus,
  undo,
  type ClockPlayer,
  type ClockState,
  type TurnPhase,
} from './clock';
import {
  clearRoster,
  handedOverRoster,
  saveClock,
  useTurnClock,
} from './useTurnClock';

/** "30 s", "2 min": a limit as the choice reads; 0 is none. */
export function limitLabel(
  limit: number,
  t: ReturnType<typeof useI18n>['t'],
): string {
  if (limit === 0) return t('timer.limitNone');
  return limit < 60_000
    ? t('timer.seconds', { count: limit / 1000 })
    : t('timer.minutes', { count: limit / 60_000 });
}

/**
 * The game night's turn clock: a chess clock for the table. One big tap passes the turn; the round counts on by
 * itself after the last player. It keeps the screen on while it runs and survives a reload mid-game.
 */
export function TurnTimer() {
  const { t } = useI18n();
  const clock = useTurnClock();
  const { state, said } = clock;
  useWakeLock(state !== undefined && running(state));

  return (
    <div
      className="flex min-h-dvh flex-col bg-background text-foreground"
      data-testid="timer-page"
    >
      {/* Over a new game's form, the bar keeps to the form's column; over a running clock, to the screen's edges. */}
      <div
        className={`flex w-full flex-wrap items-center gap-2 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 ${state ? 'px-3' : 'mx-auto max-w-xl px-4'}`}
      >
        <Link
          href="/session/"
          className={secondaryButton}
          data-testid="timer-exit"
        >
          {t('timer.exit')}
        </Link>
        <h1 className="flex-1 text-lg font-bold">{t('timer.title')}</h1>
      </div>
      {state ? <Game state={state} clock={clock} /> : <Setup clock={clock} />}
      <div aria-live="polite" className="sr-only" data-testid="timer-said">
        {said}
      </div>
    </div>
  );
}

/**
 * A new game: who plays, the limit per turn and the warning. The players are the picker's order when it handed one
 * over, else the session's players in their order, else a number of them.
 */
function Setup({ clock }: { clock: ReturnType<typeof useTurnClock> }) {
  const { t } = useI18n();
  const app = useAppState();
  const countId = useId();
  // Mounted only once the saved data is in (FeatureGate), never in the prerendered page: storage can be read here.
  const [picked, setPicked] = useState(handedOverRoster);
  const sessionPlayers: ClockPlayer[] = app.settings.features.players
    ? app.players
        .slice(0, MAX_CLOCK_PLAYERS)
        .map(({ name, colour }) => ({ name, colour }))
    : [];
  const listed = picked ?? sessionPlayers;
  const [count, setCount] = useState('4');
  const [limit, setLimit] = useState<number>(0);
  const [signal, setSignal] = useState(true);
  const parsed = Math.round(Number(count));
  const countValid =
    Number.isFinite(parsed) && parsed >= 1 && parsed <= MAX_CLOCK_PLAYERS;
  const players: ClockPlayer[] =
    listed.length > 0
      ? listed
      : countValid
        ? Array.from({ length: parsed }, (_, index) => ({
            name: t('timer.playerN', { n: index + 1 }),
            colour: colourFor(index),
          }))
        : [];

  const start = () => {
    if (players.length === 0) return;
    clearRoster();
    clock.start(players, { limit, signal });
  };

  return (
    <form
      className="mx-auto w-full max-w-xl flex-1 space-y-4 px-4 pb-8"
      onSubmit={(event) => {
        event.preventDefault();
        start();
      }}
      aria-labelledby={`${countId}-title`}
      data-testid="timer-setup"
    >
      <h2 id={`${countId}-title`} className="text-base font-semibold">
        {t('timer.setup')}
      </h2>
      <p className="text-sm text-muted-foreground">{t('timer.intro')}</p>
      {listed.length > 0 ? (
        <div>
          <p className="text-sm font-semibold">
            {t(picked ? 'timer.pickedPlayers' : 'timer.sessionPlayers')}
          </p>
          <ol className="mt-2 flex flex-wrap gap-2" data-testid="timer-roster">
            {listed.map((player, index) => (
              <li
                key={index}
                className="flex items-center gap-2 rounded-full border border-border px-3 py-1 text-sm"
              >
                <span
                  aria-hidden="true"
                  className="h-3 w-3 rounded-full"
                  style={{ background: player.colour }}
                />
                {player.name}
              </li>
            ))}
          </ol>
          {picked ? (
            <button
              type="button"
              className={`${secondaryButton} mt-2`}
              onClick={() => {
                clearRoster();
                setPicked(undefined);
              }}
              data-testid="timer-drop-pick"
            >
              {t('timer.dropPick')}
            </button>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              {t('timer.orderHint')}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <label htmlFor={countId} className="text-sm font-semibold">
            {t('timer.count')}
          </label>
          <input
            id={countId}
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_CLOCK_PLAYERS}
            value={count}
            onChange={(event) => setCount(event.target.value)}
            className={shortInput}
            data-testid="timer-count"
          />
          <p className="text-sm text-muted-foreground">
            {t(
              app.settings.features.players
                ? 'timer.addPlayers'
                : 'timer.playersOff',
            )}
          </p>
        </div>
      )}
      <div>
        <p className="mb-2 text-sm font-semibold" aria-hidden="true">
          {t('timer.limit')}
        </p>
        <Segmented
          label={t('timer.limit')}
          options={LIMITS.map((value) => ({
            value: String(value),
            label: limitLabel(value, t),
          }))}
          value={String(limit)}
          onChange={(value) => setLimit(Number(value))}
          testId="timer-limit"
        />
      </div>
      {limit > 0 && (
        <Switch
          label={t('timer.signal')}
          description={t('timer.signalHelp')}
          checked={signal}
          onChange={setSignal}
          testId="timer-signal"
        />
      )}
      <button
        type="submit"
        className={`${primaryButton} min-h-14 w-full text-lg`}
        disabled={players.length === 0}
        data-testid="timer-start"
      >
        {t('timer.start')}
      </button>
    </form>
  );
}

function Game({
  state,
  clock,
}: {
  state: ClockState;
  clock: ReturnType<typeof useTurnClock>;
}) {
  const { t } = useI18n();
  const { now, change, say, sayTurn } = clock;
  const reduced = useReducedMotion();
  const status = turnStatus(state, now);
  const player = state.players[state.current];
  const next = state.players[(state.current + 1) % state.players.length];
  const isRunning = running(state);

  const passTurn = () => {
    const changed = change(pass);
    if (changed) sayTurn(changed);
  };
  const end = () => {
    saveClock(undefined);
    toasts.show(t('timer.ended'), () => saveClock(state));
  };

  return (
    <div className="flex flex-1 flex-col gap-3 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="flex flex-wrap items-center gap-2">
        <p
          className="mr-auto text-2xl font-bold tabular"
          data-testid="timer-round"
        >
          {t('timer.round', { round: state.round })}
        </p>
        <button
          type="button"
          className={secondaryButton}
          onClick={() => {
            const changed = change(nextRound);
            if (changed) say(t('timer.saidRound', { round: changed.round }));
          }}
          data-testid="timer-next-round"
        >
          {t('timer.nextRound')}
        </button>
        <button
          type="button"
          className={secondaryButton}
          onClick={() => {
            const changed = change(undo);
            if (changed) sayTurn(changed);
          }}
          disabled={!canUndo(state)}
          data-testid="timer-undo"
        >
          {t('timer.undo')}
        </button>
        <button
          type="button"
          className={secondaryButton}
          onClick={() => change(isRunning ? pause : resume)}
          aria-pressed={!isRunning}
          data-testid="timer-pause"
        >
          {t(isRunning ? 'timer.pause' : 'timer.resume')}
        </button>
        <button
          type="button"
          className={secondaryButton}
          onClick={end}
          data-testid="timer-end"
        >
          {t('timer.end')}
        </button>
      </div>

      {/* The big target: anywhere on it passes the turn. */}
      <button
        type="button"
        onClick={passTurn}
        className={`relative flex min-h-[45dvh] flex-1 flex-col items-center justify-center gap-2 rounded-2xl border-4 bg-card px-4 py-6 text-center transition-colors ${PHASE_CLASS[status.phase]}`}
        style={{
          borderColor: status.phase === 'ok' ? player.colour : undefined,
        }}
        data-phase={status.phase}
        data-running={isRunning || undefined}
        data-testid="timer-pass"
      >
        {/* The warning's soft pulse, on a layer of its own so the text keeps its contrast; still under reduced motion. */}
        {status.phase === 'warning' && isRunning && !reduced && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 animate-pulse rounded-xl bg-accent/15"
          />
        )}
        <span className="flex items-center gap-2 text-3xl font-bold">
          <span
            aria-hidden="true"
            className="h-5 w-5 rounded-full"
            style={{ background: player.colour }}
          />
          <span data-testid="timer-current">{player.name}</span>
        </span>
        <span
          className="text-[min(22vw,8rem)] leading-none font-black tabular"
          data-testid="timer-turn"
        >
          {formatTurn(status)}
        </span>
        <span className="text-base font-semibold" data-testid="timer-phase">
          {!isRunning
            ? t('timer.paused')
            : status.phase === 'over'
              ? t('timer.over')
              : status.phase === 'warning'
                ? t('timer.warning')
                : status.remaining === undefined
                  ? t('timer.turnTime')
                  : t('timer.left')}
        </span>
        <span className="text-sm text-muted-foreground">
          {t('timer.tapToPass', { name: next.name })}
        </span>
      </button>

      <ol
        className="grid gap-1 sm:grid-cols-2"
        aria-label={t('timer.totals')}
        data-testid="timer-players"
      >
        {state.players.map((each, index) => (
          <li
            key={index}
            className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm aria-[current=true]:border-foreground aria-[current=true]:font-semibold"
            aria-current={index === state.current || undefined}
            data-testid="timer-player"
          >
            <span
              aria-hidden="true"
              className="h-3 w-3 shrink-0 rounded-full"
              style={{ background: each.colour }}
            />
            <span className="flex-1 truncate">{each.name}</span>
            <span className="tabular" data-testid="timer-player-time">
              {formatDuration(playerTime(state, index, now))}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The warning is gentle: the accent's tint; over the limit, the danger colour. Neither passes the turn by itself. */
const PHASE_CLASS: Readonly<Record<TurnPhase, string>> = {
  ok: '',
  warning: 'border-accent bg-accent/10',
  over: 'border-danger bg-danger/10',
};

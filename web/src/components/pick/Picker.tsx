'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';

import {
  primaryButton,
  secondaryButton,
  chipButton,
} from '@/components/ui/classes';
import { turnOrder } from '@/components/timer/order';
import { handOverRoster } from '@/components/timer/useTurnClock';
import { InfoButton } from '@/components/ui/Info';
import { Segmented } from '@/components/ui/Segmented';
import { EFFECTS } from '@/effects/registry';
import type { Burst } from '@/effects/types';
import { cryptoSource } from '@/engine/random';
import { useI18n } from '@/i18n/useI18n';
import { burstPower } from '@/lib/appearance';
import { useClientValue, useMediaQuery } from '@/lib/useClientValue';
import { useWakeLock } from '@/lib/useWakeLock';
import { useAppState } from '@/state/AppState';

import { announcement, status, who } from './announce';
import { ringColour, TEAM_COLOURS, TEAM_LETTERS } from './colours';
import { EffectCanvas } from './EffectCanvas';
import { buzz, FIRE, TICK, TICK_EVERY, TOUCH } from './haptics';
import {
  INITIAL,
  MAX_FINGERS,
  MIN_FINGERS,
  move,
  nextDeadline,
  pickAtOnce,
  press,
  ranks,
  release,
  restart,
  tick,
  touching,
  virtualAt,
  type PickState,
} from './machine';
import styles from './pick.module.css';
import { MAX_TEAMS, MIN_TEAMS, PICK_MODES, type PickMode } from './selection';
import { useEffectId } from './useEffectId';

/** How close (CSS px) a click has to land to a placed finger to take it away again: the ring's radius. */
const HIT_RADIUS = 56;

/** The round's clock: monotonic, so a changed system time cannot stall or skip the countdown. */
const clock = () => performance.now();

/**
 * Who starts: everyone puts a finger on the screen; once they keep still, a countdown runs and one finger is chosen
 * at random – with the active theme's firing effect. Mouse clicks place fingers too, and a form picks without touch.
 */
export function Picker() {
  const { t } = useI18n();
  const app = useAppState();
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const effect = useEffectId();
  const [source] = useState(() => cryptoSource());
  const [state, setState] = useState<PickState>(INITIAL);
  const [mode, setMode] = useState<PickMode>('start');
  const [teams, setTeams] = useState(MIN_TEAMS);
  const [count, setCount] = useState(String(Math.max(MIN_FINGERS, 4)));
  const [fullscreen, setFullscreen] = useState(false);
  const canFullscreen = useClientValue(() => document.fullscreenEnabled, false);
  const stageRef = useRef<HTMLDivElement>(null);
  // Ids for clicked fingers; kept across re-subscriptions, so a new one never repeats a placed one's id.
  const placedRef = useRef(0);
  const countId = useId();
  const haptics = app.settings.vibration && !reducedMotion;
  useWakeLock(true);

  // The clock: settling turns into the countdown, the countdown into the result.
  useEffect(() => {
    const deadline = nextDeadline(state);
    if (deadline === undefined) return;
    const timer = window.setTimeout(
      () =>
        setState((current) =>
          tick(current, Math.max(clock(), deadline), { mode, teams }, source),
        ),
      Math.max(0, deadline - clock()),
    );
    return () => window.clearTimeout(timer);
  }, [state, mode, teams, source]);

  // Haptics: ticks through the countdown, a rumble on the pick.
  const { phase, since } = state;
  useEffect(() => {
    if (!haptics) return;
    if (phase === 'result') {
      buzz(FIRE);
      return;
    }
    if (phase !== 'countdown') return;
    buzz(TICK);
    const ticks = window.setInterval(() => buzz(TICK), TICK_EVERY);
    return () => window.clearInterval(ticks);
  }, [phase, since, haptics]);

  // Fingers: Pointer Events, every pointer tracked by its id. A mouse places a finger per click instead.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const at = (event: PointerEvent) => {
      const box = stage.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    const touchId = (event: PointerEvent) => `touch-${event.pointerId}`;
    const down = (event: PointerEvent) => {
      event.preventDefault();
      const { x, y } = at(event);
      const now = clock();
      if (haptics) buzz(TOUCH);
      if (event.pointerType === 'mouse') {
        if (event.button !== 0) return;
        const id = `mouse-${++placedRef.current}`;
        setState((current) => {
          const hit =
            current.phase === 'result'
              ? undefined
              : virtualAt(current, x, y, HIT_RADIUS);
          return hit
            ? release(current, hit.id, now)
            : press(current, { id, x, y, virtual: true }, now);
        });
        return;
      }
      const id = touchId(event);
      setState((current) => press(current, { id, x, y }, now));
    };
    const moved = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') return;
      const { x, y } = at(event);
      const id = touchId(event);
      setState((current) => move(current, id, x, y));
    };
    const up = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') return;
      const id = touchId(event);
      const now = clock();
      setState((current) => release(current, id, now));
    };
    // Touch events still arrive alongside pointer events: cancelled, they cannot zoom, scroll or open a menu.
    const block = (event: Event) => event.preventDefault();
    stage.addEventListener('pointerdown', down);
    stage.addEventListener('pointermove', moved);
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    stage.addEventListener('touchstart', block, { passive: false });
    stage.addEventListener('touchmove', block, { passive: false });
    stage.addEventListener('contextmenu', block);
    return () => {
      stage.removeEventListener('pointerdown', down);
      stage.removeEventListener('pointermove', moved);
      stage.removeEventListener('pointerup', up);
      stage.removeEventListener('pointercancel', up);
      stage.removeEventListener('touchstart', block);
      stage.removeEventListener('touchmove', block);
      stage.removeEventListener('contextmenu', block);
    };
  }, [haptics]);

  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else
      void document.documentElement
        .requestFullscreen?.()
        .catch(() => undefined);
  };

  const changeMode = (next: PickMode) => {
    setMode(next);
    setState((current) => restart(current, clock()));
  };
  const changeTeams = (next: number) => {
    setTeams(next);
    setState((current) => restart(current, clock()));
  };

  const pickWithout = (players: number, names?: readonly string[]) => {
    const box = stageRef.current?.getBoundingClientRect();
    setState(
      pickAtOnce(
        players,
        { width: box?.width ?? 320, height: box?.height ?? 320 },
        { mode, teams },
        source,
        clock(),
        names,
      ),
    );
  };
  const players = app.settings.features.players
    ? app.players.slice(0, MAX_FINGERS)
    : [];
  const parsedCount = Math.round(Number(count));
  const countValid =
    Number.isFinite(parsedCount) &&
    parsedCount >= MIN_FINGERS &&
    parsedCount <= MAX_FINGERS;

  const outcome = state.phase === 'result' ? state.outcome : undefined;
  const rank = outcome ? ranks(outcome) : [];
  const bursts: Burst[] = [];
  if (outcome && !reducedMotion) {
    if (outcome.teams)
      state.fingers.forEach((finger, index) =>
        bursts.push({
          x: finger.x,
          y: finger.y,
          colour: TEAM_COLOURS[outcome.teams?.[index] ?? 0].hex,
          // Every ring goes off, so each one a little: together they are as big as one winner's.
          power: burstPower(app.settings.appearance, 0.25),
        }),
      );
    else {
      const winner = state.fingers[outcome.order[0]];
      bursts.push({
        x: winner.x,
        y: winner.y,
        colour: ringColour(winner.colour).hex,
        power: burstPower(app.settings.appearance, 1),
      });
    }
  }
  const said = announcement(state, t);
  const tint = EFFECTS[effect].tint;
  // A start player or a turn order can go straight to the turn timer: the others follow round the table.
  const router = useRouter();
  const order = app.settings.features.turnTimer ? turnOrder(state) : undefined;
  const toTimer = (order: readonly number[]) => {
    handOverRoster(
      order.map((index) => {
        const finger = state.fingers[index];
        const player = app.players.find((each) => each.name === finger.name);
        return {
          name: finger.name ?? who(finger, t),
          colour: player?.colour ?? ringColour(finger.colour).hex,
        };
      }),
    );
    router.push('/timer/');
  };

  return (
    <div
      // The stage is always dark: glow and fire need the night, whatever the app's theme.
      data-theme="dark"
      className="flex h-dvh flex-col overflow-hidden bg-background text-foreground"
      style={{
        backgroundImage: `radial-gradient(120% 80% at 50% 45%, color-mix(in srgb, ${tint} 22%, transparent), transparent 70%)`,
      }}
      data-testid="pick-page"
    >
      <div className="flex flex-wrap items-center gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
        <Link
          href="/session/"
          className={secondaryButton}
          data-testid="pick-exit"
        >
          {t('pick.exit')}
        </Link>
        <h1 className="flex-1 text-lg font-bold">{t('pick.title')}</h1>
        <InfoButton title={t('pick.fair.title')}>
          <p>{t('pick.fair.text')}</p>
          <p className="mt-2">{t('pick.fair.order')}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            {t('pick.fair.source', { source: source.name })}
          </p>
        </InfoButton>
        {canFullscreen && (
          <button
            type="button"
            className={secondaryButton}
            onClick={toggleFullscreen}
          >
            {fullscreen ? t('table.exitFullscreen') : t('table.fullscreen')}
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 px-3 pb-2">
        <div className="min-w-64 flex-1">
          <Segmented
            label={t('pick.mode')}
            options={PICK_MODES.map((value) => ({
              value,
              label: t(`pick.modes.${value}`),
            }))}
            value={mode}
            onChange={changeMode}
            testId="pick-mode"
          />
        </div>
        {mode === 'teams' && (
          <fieldset
            className="flex items-center gap-1"
            data-testid="pick-teams"
          >
            <legend className="sr-only">{t('pick.teamCount')}</legend>
            <span
              aria-hidden="true"
              className="px-1 text-sm text-muted-foreground"
            >
              {t('pick.teamCount')}
            </span>
            {Array.from(
              { length: MAX_TEAMS - MIN_TEAMS + 1 },
              (_, index) => MIN_TEAMS + index,
            ).map((value) => (
              <button
                key={value}
                type="button"
                className={chipButton}
                aria-pressed={teams === value}
                onClick={() => changeTeams(value)}
              >
                {value}
              </button>
            ))}
          </fieldset>
        )}
      </div>

      <div
        ref={stageRef}
        className={`relative flex-1 overflow-hidden ${styles.stage}`}
        data-phase={state.phase}
        data-fingers={state.fingers.length}
        data-testid="pick-stage"
      >
        {!reducedMotion && (
          <EffectCanvas
            effect={effect}
            bursts={bursts}
            round={outcome ? state.since : 0}
          />
        )}
        <div className="pointer-events-none absolute inset-x-0 top-4 px-4 text-center">
          <p className="text-xl font-bold" data-testid="pick-status">
            {status(state, t)}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {state.phase === 'result'
              ? t(touching(state) ? 'pick.liftToRestart' : 'pick.again')
              : t('pick.howTo')}
          </p>
        </div>
        {state.fingers.map((finger, index) => {
          const team = outcome?.teams?.[index];
          const colour =
            team === undefined ? ringColour(finger.colour) : TEAM_COLOURS[team];
          const place = rank[index];
          const winner = outcome !== undefined && !outcome.teams && place === 0;
          const badge = !outcome
            ? undefined
            : outcome.mode === 'order'
              ? String(place + 1)
              : outcome.mode === 'teams'
                ? TEAM_LETTERS[team ?? 0]
                : winner
                  ? t('pick.badge.starts')
                  : undefined;
          return (
            <div
              key={finger.id}
              aria-hidden="true"
              className={styles.finger}
              style={
                {
                  transform: `translate(${finger.x}px, ${finger.y}px)`,
                  '--ring': colour.hex,
                } as React.CSSProperties
              }
              data-testid="pick-finger"
              data-colour={ringColour(finger.colour).name}
              data-winner={winner || undefined}
              data-out={(outcome?.mode === 'start' && !winner) || undefined}
              data-rest={(outcome?.mode === 'order' && !winner) || undefined}
              data-rank={outcome && !outcome.teams ? place + 1 : undefined}
              data-team={team === undefined ? undefined : colour.name}
              data-lifted={finger.lifted || undefined}
              data-virtual={finger.virtual || undefined}
            >
              <div className={styles.body}>
                <div className={styles.halo} />
                <div className={styles.ring} />
                <svg className={styles.charge} viewBox="0 0 100 100">
                  <circle
                    // Restarted with every countdown.
                    key={state.phase === 'countdown' ? state.since : 'rest'}
                    cx="50"
                    cy="50"
                    r="48"
                    pathLength={100}
                  />
                </svg>
              </div>
              {badge !== undefined && (
                <span className={styles.badge}>{badge}</span>
              )}
              {finger.name !== undefined && (
                <span className={styles.name}>{finger.name}</span>
              )}
            </div>
          );
        })}
      </div>

      <form
        className="flex flex-wrap items-end gap-2 border-t border-border bg-background/80 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        onSubmit={(event) => {
          event.preventDefault();
          if (countValid) pickWithout(parsedCount);
        }}
        aria-label={t('pick.keyboard.title')}
        data-testid="pick-keyboard"
      >
        <div className="flex flex-col gap-1">
          <label htmlFor={countId} className="text-sm font-semibold">
            {t('pick.keyboard.count')}
          </label>
          <input
            id={countId}
            type="number"
            inputMode="numeric"
            min={MIN_FINGERS}
            max={MAX_FINGERS}
            value={count}
            onChange={(event) => setCount(event.target.value)}
            className="min-h-11 w-20 rounded-lg border border-control-border bg-card px-3 text-base"
            data-testid="pick-count"
          />
        </div>
        <button
          type="submit"
          className={primaryButton}
          disabled={!countValid}
          data-testid="pick-now"
        >
          {t('pick.keyboard.pick', {
            count: countValid ? parsedCount : count,
          })}
        </button>
        {players.length >= MIN_FINGERS && (
          <button
            type="button"
            className={secondaryButton}
            onClick={() =>
              pickWithout(
                players.length,
                players.map((player) => player.name),
              )
            }
            data-testid="pick-players"
          >
            {t('pick.keyboard.players', { count: players.length })}
          </button>
        )}
        {order && (
          <button
            type="button"
            className={primaryButton}
            onClick={() => toTimer(order)}
            data-testid="pick-timer"
          >
            {t('pick.toTimer')}
          </button>
        )}
      </form>
      <div
        aria-live="polite"
        className="sr-only"
        data-testid="pick-announcement"
      >
        {said}
      </div>
    </div>
  );
}

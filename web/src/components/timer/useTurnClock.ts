'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import { buzz } from '@/components/pick/haptics';
import { soundEngine } from '@/feedback/sound';
import { configureSound } from '@/feedback/useRollFeedback';
import { useI18n } from '@/i18n/useI18n';
import { useReducedMotion } from '@/lib/useMotion';
import { useAppState } from '@/state/AppState';
import type { Settings } from '@/storage/schema';

import {
  alertDue,
  parseClock,
  parseRoster,
  running,
  serializeClock,
  startClock,
  type Alert,
  type ClockOptions,
  type ClockPlayer,
  type ClockState,
  type TurnPhase,
} from './clock';

/**
 * The game lives in localStorage, not the database: it is small, read before the first frame of the page, and a
 * reload mid-game must find it there. Where site data is blocked it lives in memory for the visit.
 */
const STORAGE_KEY = 'turnClock';
// localStorage fires `storage` only in other tabs, so a change in this one needs its own event.
const CHANGE_EVENT = 'dicebuddy:turnClock';

let memory: string | null = null;

function load(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return memory;
  }
}

let cachedRaw: string | null = null;
let cachedState: ClockState | undefined;

/** The stored game, parsed once per change so useSyncExternalStore sees the same object until it changes. */
function read(): ClockState | undefined {
  const raw = load();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedState = raw === null ? undefined : parseClock(raw);
  }
  return cachedState;
}

/** Stores the game (or ends it, with undefined) and tells every reader on the page. */
export function saveClock(state: ClockState | undefined): void {
  const raw = state === undefined ? null : serializeClock(state);
  try {
    if (raw === null) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, raw);
  } catch {
    memory = raw;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** The players the picker hands over, in its order, for the timer's next game; for this tab only. */
const ROSTER_KEY = 'turnClockRoster';

export function handOverRoster(players: readonly ClockPlayer[]): void {
  try {
    sessionStorage.setItem(ROSTER_KEY, JSON.stringify(players));
  } catch {
    // Site data blocked: the timer starts from the session's players instead.
  }
}

/** The handed-over players, if any; `clear` takes them back (used, or set aside for the session's players). */
export function handedOverRoster(): ClockPlayer[] | undefined {
  try {
    const raw = sessionStorage.getItem(ROSTER_KEY);
    return raw === null ? undefined : parseRoster(raw);
  } catch {
    return undefined;
  }
}

export function clearRoster(): void {
  try {
    sessionStorage.removeItem(ROSTER_KEY);
  } catch {
    // Nothing was stored.
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

/** The time the clock is read at: four times a second while it runs and the page is seen, and on every return to it. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    document.addEventListener('visibilitychange', update);
    const timer = active ? window.setInterval(update, 250) : undefined;
    return () => {
      document.removeEventListener('visibilitychange', update);
      window.clearInterval(timer);
    };
  }, [active]);
  return now;
}

/** The warning heard and felt, each only as far as Settings → Feedback allow; never a buzz under reduced motion. */
function signal(settings: Settings, phase: TurnPhase, reduced: boolean) {
  if (settings.sound) {
    configureSound(settings);
    // The result cues' chimes: a rising one for "time is running out", a falling one for "time is up".
    soundEngine().playCue(phase === 'over' ? 'min' : 'max');
  }
  if (settings.vibration && !reduced)
    buzz(phase === 'over' ? [80, 60, 80] : [40]);
}

/**
 * The turn clock of the game night: the stored game, the time it is read at, `change` to move it on, and what the
 * page's live region says. The page using it gives the warning; one page at a time does (the timer or table mode).
 */
export function useTurnClock() {
  const { t } = useI18n();
  const app = useAppState();
  const reduced = useReducedMotion();
  const state = useSyncExternalStore(subscribe, read, () => undefined);
  const now = useNow(state !== undefined && running(state));
  const [said, say] = useState('');
  const settings = useRef(app.settings);
  useEffect(() => {
    settings.current = app.settings;
  });

  /** Applies `step` to the stored game at the current time; returns the changed game. */
  const change = useCallback(
    (step: (state: ClockState, now: number) => ClockState) => {
      unlockSound(settings.current);
      const current = read();
      if (!current) return undefined;
      const changed = step(current, Date.now());
      saveClock(changed);
      return changed;
    },
    [],
  );

  const sayTurn = useCallback(
    (game: ClockState) =>
      say(
        t('timer.saidTurn', {
          name: game.players[game.current].name,
          round: game.round,
        }),
      ),
    [t],
  );

  const start = useCallback(
    (players: readonly ClockPlayer[], options: ClockOptions) => {
      unlockSound(settings.current);
      const game = startClock(players, options, Date.now());
      saveClock(game);
      sayTurn(game);
    },
    [sayTurn],
  );

  // The warning, once per turn and phase; a threshold crossed while the page was away shows but stays quiet.
  const last = useRef<Alert | undefined>(undefined);
  useEffect(() => {
    if (!state) return;
    const due = alertDue(state, now, last.current);
    if (!due) return;
    last.current = { turn: state.turn, phase: due };
    if (state.signal) signal(app.settings, due, reduced);
    say(
      t(due === 'over' ? 'timer.saidOver' : 'timer.saidWarning', {
        name: state.players[state.current].name,
      }),
    );
  }, [state, now, app.settings, reduced, t]);

  return { state, now, start, change, said, say, sayTurn };
}

/** From a tap that drives the clock: the one moment a browser lets the warning's sound start later. */
function unlockSound(settings: Settings): void {
  if (!settings.sound) return;
  configureSound(settings);
  soundEngine().unlock();
}

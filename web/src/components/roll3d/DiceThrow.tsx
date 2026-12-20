'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';

import { diceCount, type Pool } from '@/engine/dice';
import { prefersReducedMotion } from '@/feedback/sound';
import { impactFeedback, rollFeedback } from '@/feedback/useRollFeedback';
import { useI18n } from '@/i18n/useI18n';
import { useAppState } from '@/state/AppState';
import { skinFeedback } from '@/appearance/worldSkins';
import { rollCue } from '@/state/useRoller';
import type { RollRecord, Settings } from '@/storage/schema';

import { planThrow, type ThrowPlan } from './plan';
import type { ClipRecording } from './recorder';
import { prepareLook, skinLook } from './skins';
import type { Look } from './stage';
import { diceContext } from './support';
import type { Tilt } from './tilt';

/**
 * three.js and the stage, fetched once: on the first throw or when the browser is idle. A failed fetch (offline before
 * the app was cached, a dropped connection) is not kept: that roll shows its numbers, and the next one tries again.
 */
let stageModule: Promise<typeof import('./stage')> | undefined;
export function loadStage() {
  stageModule ??= import('./stage').catch((error: unknown) => {
    stageModule = undefined;
    throw error;
  });
  return stageModule;
}

/**
 * The stage, with the look's skin and surface at hand (a registered one may come in its own chunk) and the font its
 * labels are set in: a world skin's dice use its numeral font, painted once into a texture, so it has to be there first.
 */
export async function stageFor(look: Look) {
  const [stage] = await Promise.all([
    loadStage(),
    prepareLook(look.skin, look.table),
  ]);
  const { fontFamily, fontWeight } = skinLook(look.skin, look.theme).label;
  await document.fonts
    ?.load(`${fontWeight} 32px ${fontFamily}`)
    .catch(() => undefined);
  return stage;
}

/** The page's theme, as the stylesheet resolved it. */
function currentTheme(): Look['theme'] {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

/** The dice's look: the visitor's skin and table, or the world skin's while one is on. */
export function lookOf(settings: Settings): Look {
  const { diceSkin, diceTable } = skinFeedback(settings);
  return { skin: diceSkin, table: diceTable, theme: currentTheme() };
}

/** Whether motion is held back: by the system, or by Settings → Appearance → Reduce animations. */
function motionReduced(settings: Settings): boolean {
  return prefersReducedMotion() || settings.appearance.reduceMotion;
}

/** Whether rolls are thrown as 3D dice here: switched on, motion welcome and WebGL at hand. */
export function canThrow(settings: Settings): boolean {
  return settings.dice3d && !motionReduced(settings) && diceContext() !== null;
}

interface Current {
  readonly key: string;
  readonly plan: ThrowPlan;
  readonly look: Look;
  readonly dice: number;
  /** The result's cue, played once the dice have landed (none for a hidden roll). */
  readonly cue: ReturnType<typeof rollCue>;
  /** A roll clip being recorded of this throw. */
  readonly clip?: ClipRecording;
}

/** `resting`: the dice have landed; the result shows under them while they stay (a moment, or until the tap). */
type Phase = 'idle' | 'throwing' | 'resting' | 'fading';

/**
 * The 3D throw on the Roll page. `willThrow(pool)` says before a roll whether its dice will be thrown (the roll then
 * leaves sound and vibration to the landing); `start(record, onLanded, clip)` throws the decided roll, with a clip
 * recorded of it if one is given and the tray tilted as `tilt()` says, and calls `onLanded` once its dice have landed
 * (or the throw was skipped or could not be drawn). While `hidesResult`, the result card waits under the dice; it is
 * in the page all along, and the live region announces the roll at once.
 */
export function useDiceThrow(tilt?: () => Tilt | undefined) {
  const app = useAppState();
  const settings = app.settings;
  const [current, setCurrent] = useState<Current | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [thrown, setThrown] = useState(false);
  const active = useRef<string | null>(null);
  // What to do once the thrown dice have landed (read the result aloud); run once, for the throw still in the air.
  const landing = useRef<(() => void) | undefined>(undefined);
  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  });
  const enabled = settings.dice3d && app.ready;

  // Fetch three.js and compile the shaders while the visitor builds a pool, so the first throw starts at once.
  useEffect(() => {
    if (!enabled || motionReduced(settingsRef.current)) return;
    let cancelled = false;
    const warm = () => {
      if (cancelled || diceContext() === null) return;
      const look = lookOf(settingsRef.current);
      void stageFor(look)
        .then((stage) => !cancelled && stage.warmUp(look))
        .catch(() => undefined);
    };
    const idle = window.requestIdleCallback
      ? window.requestIdleCallback(warm, { timeout: 4000 })
      : window.setTimeout(warm, 1500);
    return () => {
      cancelled = true;
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
  }, [enabled]);

  const willThrow = useCallback(
    (pool: Pool) =>
      canThrow(settingsRef.current) && planThrow(pool, null) !== null,
    [],
  );

  const colourOf = useCallback(
    (dieId: string) => app.namedDice.find((die) => die.id === dieId)?.colour,
    [app.namedDice],
  );

  // The roll is decided and on the page before it is saved, while start waits for the save: the numbers are held back
  // from the press on, so they never show before the dice fly.
  const hold = useCallback(() => setPhase('throwing'), []);
  /** No throw after all: lets go of a hold, unless an earlier throw is still in the air. */
  const release = useCallback(() => {
    if (active.current === null) setPhase('idle');
  }, []);

  const tiltRef = useRef(tilt);
  useEffect(() => {
    tiltRef.current = tilt;
  });

  const start = useCallback(
    (
      record: RollRecord,
      onLanded?: () => void,
      clip?: ClipRecording,
    ): boolean => {
      const none = () => {
        release();
        return false;
      };
      if (!canThrow(settingsRef.current) || record.source === 'manual')
        return none();
      // A hidden roll is planned from its pool alone: its values never reach the 3D layer.
      const plan = planThrow(record.pool, record.hidden ? null : record.dice, {
        colourOf,
      });
      if (!plan) return none();
      active.current = record.id;
      landing.current = onLanded;
      setCurrent({
        key: record.id,
        plan,
        look: { ...lookOf(settingsRef.current), tilt: tiltRef.current?.() },
        dice: diceCount(record.pool),
        cue: rollCue(record),
        clip,
      });
      setPhase('throwing');
      setThrown(true);
      return true;
    },
    [colourOf, release],
  );

  // The result read aloud, once: on landing, or when the dice give way sooner (skipped, or not drawn at all).
  const readAloud = useCallback((key: string) => {
    if (active.current !== key) return;
    const landed = landing.current;
    landing.current = undefined;
    landed?.();
  }, []);
  // The dice are at rest: the numbers need not wait for them to go, they show under them from here on.
  const onLanded = useCallback(
    (key: string) => {
      if (active.current !== key) return;
      setPhase((phase) => (phase === 'throwing' ? 'resting' : phase));
      readAloud(key);
    },
    [readAloud],
  );
  const onSettled = useCallback(
    (key: string) => {
      if (active.current !== key) return;
      setPhase('fading');
      readAloud(key);
    },
    [readAloud],
  );
  const onDone = useCallback((key: string) => {
    if (active.current !== key) return;
    active.current = null;
    setCurrent(null);
    setPhase('idle');
  }, []);

  /** The dice, over the page; `again` rolls again from dice held at rest (the tap that gets there clears them first). */
  const overlay = (again?: () => void, area?: RefObject<HTMLElement | null>) =>
    current && typeof document !== 'undefined'
      ? createPortal(
          <DiceOverlay
            key={current.key}
            area={area}
            current={current}
            landed={phase !== 'throwing'}
            fading={phase === 'fading'}
            onLanded={onLanded}
            onSettled={onSettled}
            onDone={onDone}
            onAgain={again}
            settings={settings}
          />,
          document.body,
        )
      : null;

  return {
    willThrow,
    hold,
    release,
    start,
    overlay,
    hidesResult: phase === 'throwing',
    /** Dice are on screen (thrown or held at rest), until they start to give way. */
    shown: current !== null && phase !== 'fading',
    /** The result card fades in after a throw; without one it shows as it always did. */
    resultClass:
      phase === 'throwing' ? 'invisible' : thrown ? 'fade-up' : undefined,
  };
}

function DiceOverlay({
  current,
  landed,
  fading,
  onLanded,
  onSettled,
  onDone,
  onAgain,
  settings,
  area,
}: {
  current: Current;
  /** Where on the screen the dice land (the wide screen's tray); the whole screen when left out. */
  area?: RefObject<HTMLElement | null>;
  /** The dice are at rest: with "until I tap", Roll again is offered on them. */
  landed: boolean;
  fading: boolean;
  onLanded: (key: string) => void;
  onSettled: (key: string) => void;
  onDone: (key: string) => void;
  /** Offered on the dice held at rest: one tap clears them and rolls again. */
  onAgain?: () => void;
  settings: Settings;
}) {
  const { t } = useI18n();
  const layer = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const settingsRef = useRef(settings);
  const againRef = useRef(onAgain);
  useEffect(() => {
    againRef.current = onAgain;
  });
  // Held at rest until the tap ("Keep the dice until I tap"): the e2e suite waits for it rather than for the clock.
  const [resting, setResting] = useState(false);
  // The dice land where they were asked to, set before the stage measures its host; the veil still covers the page.
  const areaRef = useRef(area);
  useLayoutEffect(() => {
    const rect = areaRef.current?.current?.getBoundingClientRect();
    if (!rect) return;
    const top = Math.max(0, rect.top);
    Object.assign(host.current!.style, {
      inset: 'auto',
      left: `${rect.left}px`,
      top: `${top}px`,
      width: `${rect.width}px`,
      height: `${Math.min(rect.bottom, window.innerHeight) - top}px`,
    });
  }, []);

  useEffect(() => {
    const element = host.current!;
    const { key, plan, look, dice, cue, clip } = current;
    let cancelled = false;
    let skip: (() => void) | undefined;
    let stopFeedback: (() => void) | undefined;
    let release: (() => void) | undefined;
    const fallBack = () => {
      if (cancelled) return;
      cancelled = true;
      // No dice were thrown, so there is nothing to record.
      clip?.cancel();
      rollFeedback(settingsRef.current, dice, cue);
      onSettled(key);
      onDone(key);
    };
    // Should three.js not arrive in time (a first visit on a slow line), the numbers do not wait for it.
    const late = window.setTimeout(fallBack, 1500);
    stageFor(look)
      .then((stage) => {
        window.clearTimeout(late);
        if (cancelled) return;
        release = () => stage.releaseDice(element);
        const handle = stage.throwDice(
          element,
          plan,
          look,
          {
            onStart: () => {
              if (handle)
                stopFeedback = impactFeedback(
                  settingsRef.current,
                  handle.hits,
                  cue,
                );
            },
            onLanded: () => onLanded(key),
            onSettled: () => onSettled(key),
            onDone: () => {
              clip?.finish();
              onDone(key);
            },
            onFrame: clip ? (canvas) => clip.frame(canvas) : undefined,
            onRest: () => {
              // A clip ends where the dice land, not at the tap that clears them.
              clip?.finish();
              setResting(true);
            },
          },
          { stay: settingsRef.current.diceUntilTap },
        );
        if (!handle) return fallBack();
        skip = () => handle.skip();
      })
      .catch(fallBack);

    // A tap anywhere or any key jumps to the result. The layer never takes focus: its press is held back, and it skips on
    // the click, once the whole tap is over, so neither the press nor the release lands on what lies beneath.
    const skipNow = (event?: Event) => {
      stopFeedback?.();
      // Before three.js has arrived there is nothing to skip yet: the numbers come straight away.
      if (skip) skip();
      else fallBack();
      // Roll again is handled here, with the tap that clears the dice: by the time a click handler of its own would run,
      // the cleared dice have taken the button with them.
      if ((event?.target as Element | null)?.closest('[data-roll-again]'))
        againRef.current?.();
    };
    const keepFocus = (event: Event) => event.preventDefault();
    // The page under the dice stays where it is: no wheel or touch scrolls it while they are out (touch-none below).
    const holdPage = (event: Event) => event.preventDefault();
    // The key that skips does only that: Space or Enter on the focused Roll button, or a shortcut such as R, would
    // otherwise roll again at once. Combinations with Ctrl, Alt or Cmd belong to the browser and pass.
    const skipKey = (event: KeyboardEvent) => {
      skipNow();
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const target = layer.current!;
    target.addEventListener('click', skipNow);
    target.addEventListener('mousedown', keepFocus);
    target.addEventListener('wheel', holdPage, { passive: false });
    window.addEventListener('keydown', skipKey, true);
    return () => {
      cancelled = true;
      window.clearTimeout(late);
      target.removeEventListener('click', skipNow);
      target.removeEventListener('mousedown', keepFocus);
      target.removeEventListener('wheel', holdPage);
      window.removeEventListener('keydown', skipKey, true);
      skip?.();
      release?.();
    };
  }, [current, onLanded, onSettled, onDone]);

  return (
    <div
      ref={layer}
      aria-hidden="true"
      data-testid="dice-3d"
      data-state={fading ? 'fading' : resting ? 'resting' : 'throwing'}
      // What the dice land showing, as the plan has it: the e2e suite checks it against the result (or '?' when hidden).
      data-showing={current.plan.bodies
        .map((body) => (body.slot === undefined ? '?' : body.labels[body.slot]))
        .join(' ')}
      data-table={current.look.table}
      data-landed={landed || undefined}
      // Frosted glass over the page while the dice are out: they show the roll. Without transparency, a plain veil.
      className={`fixed inset-0 z-[60] cursor-pointer touch-none overscroll-none bg-background/35 backdrop-blur-md backdrop-saturate-150 transition-opacity duration-150 ease-out reduce-transparency:bg-background/90 reduce-transparency:backdrop-blur-none ${fading ? 'opacity-0' : 'opacity-100'}`}
    >
      <div ref={host} className="absolute inset-0" />
      {current.plan.omitted > 0 && (
        <span className="absolute top-[calc(env(safe-area-inset-top)+4.5rem)] left-1/2 -translate-x-1/2 rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold text-muted-foreground tabular">
          {t('roll3d.more', { count: current.plan.omitted })}
        </span>
      )}
      <div className="absolute inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] flex flex-col items-center gap-3 px-4 text-center">
        {onAgain && settings.diceUntilTap && landed && (
          // Pointer only, like the layer itself: a key clears the dice and leaves focus on the Roll button, which rolls
          // again from there.
          <button
            type="button"
            tabIndex={-1}
            data-testid="dice-3d-again"
            // The layer's tap clears the dice and then rolls again (skipNow above).
            data-roll-again
            className="fade-up inline-flex h-11 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground shadow-lg shadow-black/20"
          >
            <span aria-hidden="true">↻</span>
            {t('roll3d.again')}
          </button>
        )}
        {/* On a pill of its own, readable over whatever lies under the glass. */}
        <span className="rounded-full bg-card/85 px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm reduce-transparency:bg-card">
          {t(settings.diceUntilTap ? 'roll3d.continue' : 'roll3d.skip')}
        </span>
      </div>
    </div>
  );
}

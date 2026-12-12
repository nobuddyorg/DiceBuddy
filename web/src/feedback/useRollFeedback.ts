'use client';

import { useEffect, useRef } from 'react';

import { skinFeedback } from '@/appearance/worldSkins';
import type { Settings } from '@/storage/schema';

import type { ResultCue } from './plan';
import { shakeDetector } from './shake';
import {
  hapticsSupported,
  impactVibration,
  playImpactSound,
  prefersReducedMotion,
  soundEngine,
  vibrate,
  type Impact,
} from './sound';

/** The sound engine set as the settings say: on or off, which pack (a world skin's own while one is on), how loud. */
export function configureSound(settings: Settings): void {
  soundEngine().configure({
    enabled: settings.sound,
    pack: skinFeedback(settings).soundPack,
    volume: settings.soundVolume,
  });
}

/** Keeps the sound engine in step with the settings, for sounds not started by a roll (a 3D table's impacts). */
export function useSoundSettings(settings: Settings): void {
  useEffect(() => configureSound(settings), [settings]);
}

/**
 * Sound and vibration for a roll, each only when switched on; vibration also stays off under reduced motion. `cue`
 * works out the result's cue, only asked when result cues are on (and never for a hidden roll: the caller leaves it out).
 */
export function rollFeedback(
  settings: Settings,
  dice: number,
  cue?: () => ResultCue | undefined,
): void {
  configureSound(settings);
  const engine = soundEngine();
  const plan = engine.playRoll(dice);
  if (settings.sound && settings.resultCues && cue) {
    const kind = cue();
    // After the dice have settled.
    if (kind) engine.playCue(kind, plan.end + 0.12);
  }
  if (settings.vibration && !prefersReducedMotion()) vibrate(plan);
}

/**
 * Sound and vibration in step with the 3D dice touching down, each only when switched on, and the result's cue once
 * they have landed. Returns a function that stops what is still to come, for when the animation is skipped.
 */
export function impactFeedback(
  settings: Settings,
  impacts: readonly Impact[],
  cue?: () => ResultCue | undefined,
): () => void {
  configureSound(settings);
  const stopSound = settings.sound ? playImpactSound(impacts) : undefined;
  if (settings.sound && settings.resultCues && cue) {
    const kind = cue();
    const landed = Math.max(0, ...impacts.map((hit) => hit.time));
    if (kind) soundEngine().playCue(kind, landed + 0.12);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  if (settings.vibration && !prefersReducedMotion() && hapticsSupported()) {
    const { delay, pattern } = impactVibration(impacts);
    if (pattern.length > 0)
      timer = setTimeout(() => navigator.vibrate(pattern), delay);
  }
  return () => {
    stopSound?.();
    if (timer !== undefined) clearTimeout(timer);
  };
}

/** Calls `onShake` when the device is shaken, while `enabled`. */
export function useShakeToRoll(enabled: boolean, onShake: () => void): void {
  const callback = useRef(onShake);
  useEffect(() => {
    callback.current = onShake;
  });
  useEffect(() => {
    if (
      !enabled ||
      typeof window === 'undefined' ||
      !('DeviceMotionEvent' in window)
    )
      return;
    const detect = shakeDetector();
    const listener = (event: DeviceMotionEvent) => {
      const acceleration = event.accelerationIncludingGravity;
      if (!acceleration) return;
      if (
        detect(
          {
            x: acceleration.x ?? 0,
            y: acceleration.y ?? 0,
            z: acceleration.z ?? 0,
          },
          event.timeStamp,
        )
      )
        callback.current();
    };
    window.addEventListener('devicemotion', listener);
    return () => window.removeEventListener('devicemotion', listener);
  }, [enabled]);
}

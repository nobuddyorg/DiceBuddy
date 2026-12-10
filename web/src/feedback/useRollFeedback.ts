'use client';

import { useEffect, useRef } from 'react';

import type { Settings } from '@/storage/schema';

import type { ResultCue } from './plan';
import { shakeDetector } from './shake';
import { prefersReducedMotion, soundEngine, vibrate } from './sound';

/** The sound engine set as the settings say: on or off, which pack, how loud. */
export function configureSound(settings: Settings): void {
  soundEngine().configure({
    enabled: settings.sound,
    pack: settings.soundPack,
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

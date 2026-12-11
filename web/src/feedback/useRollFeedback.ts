'use client';

import { useEffect, useRef } from 'react';

import type { Settings } from '@/storage/schema';

import { shakeDetector } from './shake';
import {
  impactVibration,
  playImpactSound,
  playRollSound,
  prefersReducedMotion,
  vibrate,
  type Impact,
} from './sound';

/** Sound and vibration for a roll, each only when switched on; vibration also stays off under reduced motion. */
export function rollFeedback(settings: Settings, dice: number): void {
  if (settings.sound) playRollSound(dice);
  if (settings.vibration && !prefersReducedMotion()) vibrate(dice);
}

/**
 * Sound and vibration in step with the 3D dice touching down, each only when switched on. Returns a function that
 * stops what is still to come, for when the animation is skipped.
 */
export function impactFeedback(
  settings: Settings,
  impacts: readonly Impact[],
): () => void {
  const stopSound = settings.sound ? playImpactSound(impacts) : undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  if (
    settings.vibration &&
    !prefersReducedMotion() &&
    typeof navigator !== 'undefined' &&
    typeof navigator.vibrate === 'function'
  ) {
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

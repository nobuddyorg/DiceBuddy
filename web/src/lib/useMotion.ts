'use client';

import { useEffect, useRef, useState } from 'react';

import { useAppState } from '@/state/AppState';

import { countUpValue, roundLike } from './motion';
import { useMediaQuery } from './useClientValue';

/** Whether to hold motion back: the system asks for it, or Settings → Appearance → Reduce animations is on. */
export function useReducedMotion(): boolean {
  const system = useMediaQuery('(prefers-reduced-motion: reduce)');
  const { settings } = useAppState();
  return system || settings.appearance.reduceMotion;
}

/** The same, read once outside React: for code that runs on an event, such as the theme switch. */
export function reducedMotionNow(): boolean {
  return (
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    document.documentElement.getAttribute('data-motion') === 'reduce'
  );
}

/**
 * A number that counts to `target` instead of jumping: on every change it runs from where it stands to the new value,
 * easing out over `duration` ms. It starts at `from` (default: the target itself, so a first render shows the real
 * value and only later changes count). With reduced motion, or the tab hidden, it jumps.
 */
export function useCountUp(
  target: number,
  { duration = 700, from }: { duration?: number; from?: number } = {},
): number {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(from ?? target);
  const shownRef = useRef(shown);

  useEffect(() => {
    const start = shownRef.current;
    if (start === target) return;
    let frame = 0;
    const set = (value: number) => {
      shownRef.current = value;
      setShown(value);
    };
    if (reduced || document.hidden || !Number.isFinite(target)) {
      frame = requestAnimationFrame(() => set(target));
      return () => cancelAnimationFrame(frame);
    }
    const began = performance.now();
    const tick = (now: number) => {
      const elapsed = now - began;
      set(roundLike(countUpValue(start, target, elapsed, duration), target));
      if (elapsed < duration) frame = requestAnimationFrame(tick);
      else set(target);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration, reduced]);

  return shown;
}

// Haptics for the picker, through navigator.vibrate: where it is missing (iOS Safari) every call quietly does nothing.

/** A short tick while the countdown runs. */
export const TICK: readonly number[] = [12];
/** A finger joins or leaves. */
export const TOUCH: readonly number[] = [6];
/** The pick: a rumble that builds and lands. */
export const FIRE: readonly number[] = [40, 40, 60, 40, 180];

/** How often the countdown ticks (ms). */
export const TICK_EVERY = 500;

export function buzz(pattern: readonly number[]): void {
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.vibrate === 'function'
  )
    navigator.vibrate([...pattern]);
}

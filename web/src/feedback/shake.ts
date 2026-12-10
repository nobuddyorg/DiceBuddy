/** A shake is this many strong jolts (acceleration change above the threshold) within the window. */
export const SHAKE_THRESHOLD = 15;
export const SHAKE_JOLTS = 3;
export const SHAKE_WINDOW_MS = 800;
/** After a shake, ignore motion this long, so one shake is one roll. */
export const SHAKE_COOLDOWN_MS = 1200;

export interface Acceleration {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Counts jolts in a stream of acceleration samples and says when they add up to a shake. Pure: time is passed in. */
export function shakeDetector() {
  let previous: Acceleration | undefined;
  // Stryker disable next-line ArrayDeclaration: the window filter below drops anything that is not a time.
  let jolts: number[] = [];
  let quietUntil = 0;
  return (sample: Acceleration, now: number): boolean => {
    const last = previous;
    previous = sample;
    if (!last || now < quietUntil) return false;
    const change =
      Math.abs(sample.x - last.x) +
      Math.abs(sample.y - last.y) +
      Math.abs(sample.z - last.z);
    if (change < SHAKE_THRESHOLD) return false;
    jolts = [...jolts.filter((time) => now - time < SHAKE_WINDOW_MS), now];
    if (jolts.length < SHAKE_JOLTS) return false;
    // Stryker disable next-line ArrayDeclaration: the window filter above drops anything that is not a time.
    jolts = [];
    quietUntil = now + SHAKE_COOLDOWN_MS;
    return true;
  };
}

type MotionPermission = {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

/** iOS asks before it hands out motion data, and only from a tap; elsewhere motion is simply there (or not at all). */
export async function requestMotionPermission(): Promise<
  'granted' | 'denied' | 'unsupported'
> {
  if (typeof window === 'undefined' || !('DeviceMotionEvent' in window))
    return 'unsupported';
  const motion = window.DeviceMotionEvent as unknown as MotionPermission;
  if (typeof motion.requestPermission !== 'function') return 'granted';
  try {
    return await motion.requestPermission();
  } catch {
    return 'denied';
  }
}

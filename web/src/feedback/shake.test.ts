import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  requestMotionPermission,
  type Acceleration,
  shakeDetector,
  SHAKE_COOLDOWN_MS,
  SHAKE_THRESHOLD,
  SHAKE_WINDOW_MS,
} from './shake';

const still = { x: 0, y: 0, z: 9.8 };
const jolt = (sign: number) => ({ x: 12 * sign, y: 6 * sign, z: 9.8 });

describe('shake detection', () => {
  it('ignores a device lying still or a single bump', () => {
    const detect = shakeDetector();
    expect(detect(still, 0)).toBe(false);
    expect(detect(still, 50)).toBe(false);
    expect(detect(jolt(1), 100)).toBe(false);
    expect(detect(still, 150)).toBe(false);
  });

  it('fires on three jolts within the window, once', () => {
    const detect = shakeDetector();
    detect(still, 0);
    expect(detect(jolt(1), 100)).toBe(false);
    expect(detect(jolt(-1), 200)).toBe(false);
    expect(detect(jolt(1), 300)).toBe(true);
    expect(detect(jolt(-1), 400)).toBe(false);
    expect(detect(jolt(1), 300 + SHAKE_COOLDOWN_MS + 10)).toBe(false);
  });

  it('forgets jolts outside the window', () => {
    const detect = shakeDetector();
    detect(still, 0);
    detect(jolt(1), 100);
    detect(jolt(-1), 200);
    expect(detect(jolt(1), 2000)).toBe(false);
  });
});

describe('shake detection details', () => {
  /** Feeds samples at the given times and returns the times it fired at. */
  function firesAt(samples: readonly (readonly [Acceleration, number])[]) {
    const detect = shakeDetector();
    return samples
      .filter(([sample, now]) => detect(sample, now))
      .map(([, now]) => now);
  }

  it('ignores every jolt during the cool-down and listens again right at its end', () => {
    const quietUntil = 300 + SHAKE_COOLDOWN_MS;
    expect(
      firesAt([
        [still, 0],
        [jolt(1), 100],
        [jolt(-1), 200],
        [jolt(1), 300],
        [jolt(-1), 400],
        [jolt(1), 500],
        [jolt(-1), 600],
        [jolt(1), quietUntil],
        [jolt(-1), quietUntil + 100],
        [jolt(1), quietUntil + 200],
      ]),
    ).toEqual([300, quietUntil + 200]);
  });

  it('counts a change on any axis, from the threshold up', () => {
    const along = (axis: 'x' | 'y' | 'z', size: number) => [
      [{ x: 0, y: 9.8, z: 0 }, 1000] as const,
      [{ x: 0, y: 9.8, z: 0, [axis]: size }, 1100] as const,
      [{ x: 0, y: 9.8, z: 0 }, 1200] as const,
      [{ x: 0, y: 9.8, z: 0, [axis]: size }, 1300] as const,
    ];
    expect(firesAt(along('x', SHAKE_THRESHOLD))).toEqual([1300]);
    expect(firesAt(along('y', 9.8 + SHAKE_THRESHOLD))).toEqual([1300]);
    expect(firesAt(along('z', 20))).toEqual([1300]);
    expect(firesAt(along('x', SHAKE_THRESHOLD - 0.1))).toEqual([]);
  });

  it('never fires for a phone held still, upright or flat', () => {
    const upright = { x: 0, y: 9.8, z: 0 };
    expect(
      firesAt(
        Array.from(
          { length: 10 },
          (_, index) => [upright, index * 50] as const,
        ),
      ),
    ).toEqual([]);
  });

  it('keeps a jolt for less than the window, late in the day too', () => {
    const start = 1_000_000;
    expect(
      firesAt([
        [still, start],
        [jolt(1), start + 100],
        [jolt(-1), start + 200],
        [jolt(1), start + 300],
      ]),
    ).toEqual([start + 300]);
    // The first jolt is exactly a window old by the third: forgotten.
    expect(
      firesAt([
        [still, start],
        [jolt(1), start + 100],
        [jolt(-1), start + 500],
        [jolt(1), start + 100 + SHAKE_WINDOW_MS],
      ]),
    ).toEqual([]);
  });
});

describe('motion permission', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is unsupported where there is no window', async () => {
    await expect(requestMotionPermission()).resolves.toBe('unsupported');
  });

  it('is unsupported where the browser has no motion events', async () => {
    vi.stubGlobal('window', {});
    await expect(requestMotionPermission()).resolves.toBe('unsupported');
  });

  it('is simply granted where the browser does not ask', async () => {
    vi.stubGlobal('window', { DeviceMotionEvent: class {} });
    await expect(requestMotionPermission()).resolves.toBe('granted');
  });

  it("passes on iOS's answer, and a refusal to ask as denied", async () => {
    const motion = (answer: () => Promise<string>) =>
      vi.stubGlobal('window', {
        DeviceMotionEvent: { requestPermission: answer },
      });
    motion(() => Promise.resolve('granted'));
    await expect(requestMotionPermission()).resolves.toBe('granted');
    motion(() => Promise.resolve('denied'));
    await expect(requestMotionPermission()).resolves.toBe('denied');
    motion(() => Promise.reject(new Error('not from a tap')));
    await expect(requestMotionPermission()).resolves.toBe('denied');
  });
});

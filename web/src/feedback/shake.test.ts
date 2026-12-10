import { describe, expect, it } from 'vitest';

import { shakeDetector, SHAKE_COOLDOWN_MS } from './shake';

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

describe('motion permission', () => {
  it('is unsupported where there is no window', async () => {
    const { requestMotionPermission } = await import('./shake');
    await expect(requestMotionPermission()).resolves.toBe('unsupported');
  });
});

import { describe, expect, it } from 'vitest';

import { DEFAULT_SETTINGS } from './schema';

describe('default settings', () => {
  it('start with sound, vibration, the fallacy hint and STUN on, shake off, and 2d6', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      sound: true,
      vibration: true,
      shake: false,
      fallacyHint: true,
      stun: true,
      lastPool: '2d6',
    });
  });
});

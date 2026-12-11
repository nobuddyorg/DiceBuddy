import { describe, expect, it } from 'vitest';

import { DEFAULT_FEATURES, DEFAULT_SETTINGS, FEATURES } from './schema';

// The other defaults are pinned in settings.test.ts.
describe('default settings', () => {
  it('start with 2d6 on the table', () => {
    expect(DEFAULT_SETTINGS.lastPool).toBe('2d6');
  });
});

describe('default features', () => {
  it('name every extra, each switched off', () => {
    expect(Object.keys(DEFAULT_FEATURES).sort()).toEqual([...FEATURES].sort());
    expect(Object.values(DEFAULT_FEATURES)).toEqual(FEATURES.map(() => false));
  });
});

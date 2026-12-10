import { describe, expect, it } from 'vitest';

import { DEFAULT_SETTINGS } from './schema';

// The other defaults are pinned in settings.test.ts.
describe('default settings', () => {
  it('start with 2d6 on the table', () => {
    expect(DEFAULT_SETTINGS.lastPool).toBe('2d6');
  });
});

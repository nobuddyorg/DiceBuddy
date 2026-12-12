import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import {
  BOOT_ATTRIBUTE,
  BOOT_LIMIT_MS,
  BOOTED_ATTRIBUTE,
  bootScript,
  showPage,
} from './boot';

/** An element's attributes, as far as the opening touches them: their names, and the value each was set to. */
function fakeRoot(initial: string[] = []) {
  const attributes = new Set(initial);
  const values = new Map<string, string>();
  return {
    attributes,
    values,
    hasAttribute: (name: string) => attributes.has(name),
    removeAttribute: (name: string) => void attributes.delete(name),
    setAttribute: (name: string, value: string) => {
      attributes.add(name);
      values.set(name, value);
    },
  };
}

describe('bootScript', () => {
  it('hides the content before the first paint, and shows it again after the limit', () => {
    const root = fakeRoot();
    const timers: { run: () => void; ms: number }[] = [];
    runInNewContext(bootScript(), {
      document: { documentElement: root },
      setTimeout: (run: () => void, ms: number) => timers.push({ run, ms }),
    });
    expect([...root.attributes]).toEqual([BOOT_ATTRIBUTE]);
    expect(timers).toHaveLength(1);
    expect(timers[0].ms).toBe(BOOT_LIMIT_MS);
    timers[0].run();
    expect([...root.attributes]).toEqual([]);
  });

  it('gives the app a few seconds at most', () => {
    expect(BOOT_LIMIT_MS).toBe(3000);
  });
});

describe('showPage', () => {
  it('shows hidden content and marks it for the fade', () => {
    const root = fakeRoot([BOOT_ATTRIBUTE]);
    showPage(root);
    expect([...root.attributes]).toEqual([BOOTED_ATTRIBUTE]);
    // A bare attribute, as `[data-booted]` in globals.css asks.
    expect(root.values.get(BOOTED_ATTRIBUTE)).toBe('');
  });

  it('leaves content alone that is already shown, so it does not fade in again', () => {
    const shownByTimer = fakeRoot();
    showPage(shownByTimer);
    expect([...shownByTimer.attributes]).toEqual([]);

    const shownBefore = fakeRoot([BOOT_ATTRIBUTE]);
    showPage(shownBefore);
    showPage(shownBefore);
    expect([...shownBefore.attributes]).toEqual([BOOTED_ATTRIBUTE]);
  });

  it('names the attributes globals.css styles', () => {
    expect(BOOT_ATTRIBUTE).toBe('data-booting');
    expect(BOOTED_ATTRIBUTE).toBe('data-booted');
  });
});

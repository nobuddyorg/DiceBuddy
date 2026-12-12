import { afterEach, describe, expect, it, vi } from 'vitest';

import { readStored, writeStored } from './siteStorage';

/** A localStorage stand-in over a map. */
function fakeStorage() {
  const map = new Map<string, string>();
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  } as Storage;
  return { map, storage: () => storage };
}

/** localStorage as a browser that blocks site data has it: every access throws. */
const refusing = (): Storage => {
  throw new DOMException('The operation is insecure.', 'SecurityError');
};

describe('site storage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads and writes localStorage where it is allowed', () => {
    const { map, storage } = fakeStorage();
    expect(readStored('lang', storage)).toBeNull();
    writeStored('lang', 'de', storage);
    expect(map.get('lang')).toBe('de');
    expect(readStored('lang', storage)).toBe('de');
    writeStored('lang', null, storage);
    expect(map.has('lang')).toBe(false);
    expect(readStored('lang', storage)).toBeNull();
  });

  it('keeps a choice for the visit where localStorage refuses', () => {
    expect(readStored('refused-theme', refusing)).toBeNull();
    writeStored('refused-theme', 'dark', refusing);
    expect(readStored('refused-theme', refusing)).toBe('dark');
    writeStored('refused-theme', null, refusing);
    expect(readStored('refused-theme', refusing)).toBeNull();
  });

  it('uses the page’s localStorage unless told otherwise', () => {
    const { map, storage } = fakeStorage();
    vi.stubGlobal('localStorage', storage());
    writeStored('page-key', 'kept');
    expect(map.get('page-key')).toBe('kept');
    expect(readStored('page-key')).toBe('kept');
    writeStored('page-key', null);
    expect(map.has('page-key')).toBe(false);
  });

  it('keeps what the visit chose out of a localStorage that works', () => {
    writeStored('only-in-memory', 'x', refusing);
    expect(readStored('only-in-memory', fakeStorage().storage)).toBeNull();
  });
});

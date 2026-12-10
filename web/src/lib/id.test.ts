import { describe, expect, it } from 'vitest';

import { newId } from './id';

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('newId', () => {
  it('is a version-4 UUID', () => {
    for (let i = 0; i < 100; i++) expect(newId()).toMatch(UUID_V4);
  });

  it('sets the version and variant bits whatever the random bytes', () => {
    expect(newId((bytes) => bytes.fill(0xff))).toBe(
      'ffffffff-ffff-4fff-bfff-ffffffffffff',
    );
    expect(newId((bytes) => bytes.fill(0))).toBe(
      '00000000-0000-4000-8000-000000000000',
    );
  });

  it('does not repeat', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => newId()));
    expect(ids.size).toBe(1000);
  });
});

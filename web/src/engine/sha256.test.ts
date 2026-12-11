import { createHash, createHmac } from 'node:crypto';

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { fromHex, hmacSha256, sha256, toHex, utf8 } from './sha256';

describe('sha256', () => {
  it('matches the FIPS 180-4 examples', () => {
    expect(toHex(sha256(utf8('abc')))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(toHex(sha256(utf8('')))).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });

  it('matches Node for any message, multi-block ones included', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 300 }), (bytes) => {
        expect(toHex(sha256(bytes))).toBe(
          createHash('sha256').update(bytes).digest('hex'),
        );
      }),
    );
  });

  it('matches Node for HMAC, long keys included', () => {
    fc.assert(
      fc.property(
        fc.uint8Array({ maxLength: 100 }),
        fc.uint8Array({ maxLength: 100 }),
        (key, message) => {
          expect(toHex(hmacSha256(key, message))).toBe(
            createHmac('sha256', key).update(message).digest('hex'),
          );
        },
      ),
    );
  });

  it('hashes keys longer than a block first', () => {
    const key = new Uint8Array(100).fill(7);
    expect(toHex(hmacSha256(key, utf8('x')))).toBe(
      createHmac('sha256', key).update('x').digest('hex'),
    );
  });

  it('round-trips hex and refuses what is not hex', () => {
    expect(toHex(fromHex('00ff10'))).toBe('00ff10');
    expect(() => fromHex('abc')).toThrow(TypeError);
    expect(() => fromHex('zz')).toThrow(TypeError);
  });
});

describe('sha256 details', () => {
  it('uses a key of exactly one block as it is', () => {
    const key = new Uint8Array(64).fill(9);
    expect(toHex(hmacSha256(key, utf8('x')))).toBe(
      createHmac('sha256', key).update('x').digest('hex'),
    );
  });

  it('round-trips seeds of any length through hex', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 40 }), (bytes) => {
        expect(fromHex(toHex(bytes))).toEqual(bytes);
      }),
    );
    expect(() => fromHex('abc')).toThrow('not a hex string');
  });
});

import { deflateRawSync } from 'node:zlib';

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  CHUNK,
  deflateRaw,
  fromBase64,
  fromBase64Url,
  inflateRaw,
  InflateLimitError,
  toBase64,
  toBase64Url,
} from './bytes';

const bytes = (...values: number[]) => new Uint8Array(values);

describe('base64', () => {
  it('encodes bytes as base64', () => {
    expect(toBase64(bytes())).toBe('');
    expect(toBase64(bytes(0))).toBe('AA==');
    expect(toBase64(bytes(0, 255, 7))).toBe('AP8H');
    expect(toBase64(bytes(0, 1, 2, 250, 255, 128))).toBe('AAEC+v+A');
    expect(toBase64(new TextEncoder().encode('DiceBuddy'))).toBe(
      'RGljZUJ1ZGR5',
    );
  });

  it('encodes a photo larger than one chunk whole, in order', () => {
    const large = Uint8Array.from(
      { length: CHUNK * 2 + 3 },
      (_, i) => (i * 7) % 256,
    );
    const encoded = toBase64(large);
    expect(encoded.length).toBe(4 * Math.ceil(large.length / 3));
    expect(fromBase64(encoded)).toEqual(large);
    expect(CHUNK).toBe(0x8000);
  });

  it('decodes what it encoded, for any bytes', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 300 }), (data) => {
        expect(fromBase64(toBase64(data))).toEqual(data);
      }),
    );
  });

  it('decodes base64, and nothing else', () => {
    expect(fromBase64('AP8H')).toEqual(bytes(0, 255, 7));
    expect(fromBase64('')).toEqual(bytes());
    expect(fromBase64('%%%')).toBeUndefined();
    expect(fromBase64('A')).toBeUndefined();
  });
});

describe('base64url', () => {
  it('writes - and _ for + and /, without padding', () => {
    expect(toBase64Url(bytes(0, 1, 2, 250, 255, 128))).toBe('AAEC-v-A');
    expect(toBase64Url(bytes(251, 255))).toBe('-_8');
    expect(toBase64Url(bytes(0))).toBe('AA');
    expect(toBase64Url(bytes())).toBe('');
  });

  it('reads it back, with or without padding', () => {
    expect(fromBase64Url('AAEC-v-A')).toEqual(bytes(0, 1, 2, 250, 255, 128));
    expect(fromBase64Url('-_8')).toEqual(bytes(251, 255));
    expect(fromBase64Url('AA==')).toEqual(bytes(0));
  });

  it('decodes what it encoded, for any bytes', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 300 }), (data) => {
        expect(fromBase64Url(toBase64Url(data))).toEqual(data);
      }),
    );
  });

  it('throws on text that is not base64url', () => {
    expect(() => fromBase64Url('A')).toThrow(new SyntaxError('not base64url'));
    expect(() => fromBase64Url('%%')).toThrow(SyntaxError);
  });
});

describe('raw deflate', () => {
  const text = new TextEncoder().encode('DiceBuddy '.repeat(50));

  it('deflates as zlib does without a header, smaller than it was', async () => {
    const deflated = await deflateRaw(text);
    expect(deflated.length).toBeLessThan(text.length);
    expect(await inflateRaw(deflated)).toEqual(text);
    expect(await inflateRaw(new Uint8Array(deflateRawSync(text)))).toEqual(
      text,
    );
  });

  it('inflates up to its limit exactly, and stops past it', async () => {
    const deflated = await deflateRaw(text);
    expect(await inflateRaw(deflated, text.length)).toEqual(text);
    const refusal = inflateRaw(deflated, text.length - 1);
    await expect(refusal).rejects.toThrow(InflateLimitError);
    await expect(refusal).rejects.toThrow('inflated past its limit');
  });

  it('throws on bytes that are not raw deflate', async () => {
    await expect(inflateRaw(bytes(255, 255, 255))).rejects.toThrow();
    await expect(inflateRaw(bytes(255, 255, 255))).rejects.not.toThrow(
      InflateLimitError,
    );
  });

  it('keeps an empty input empty both ways', async () => {
    expect(await inflateRaw(await deflateRaw(bytes()))).toEqual(bytes());
  });
});

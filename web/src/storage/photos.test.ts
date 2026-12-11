import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  CHUNK,
  exportPhoto,
  fromBase64,
  importPhoto,
  toBase64,
} from './photos';

const bytes = (...values: number[]) => new Uint8Array(values);

describe('base64', () => {
  it('encodes bytes as base64', () => {
    expect(toBase64(bytes())).toBe('');
    expect(toBase64(bytes(0))).toBe('AA==');
    expect(toBase64(bytes(0, 255, 7))).toBe('AP8H');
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

describe('a photo in an export', () => {
  it('carries its owner, type, size and bytes', async () => {
    expect(
      await exportPhoto({
        id: 'named:red',
        blob: new Blob([bytes(0, 255, 7)], { type: 'image/jpeg' }),
        width: 512,
        height: 384,
      }),
    ).toEqual({
      id: 'named:red',
      type: 'image/jpeg',
      width: 512,
      height: 384,
      data: 'AP8H',
    });
  });

  const entry = {
    id: 'set:ruby',
    type: 'image/webp',
    width: 3,
    height: 2,
    data: 'AP8H',
  };

  it('comes back as the photo it was', async () => {
    const photo = importPhoto(entry);
    expect(photo).toMatchObject({ id: 'set:ruby', width: 3, height: 2 });
    expect(photo?.blob.type).toBe('image/webp');
    expect(new Uint8Array(await photo!.blob.arrayBuffer())).toEqual(
      bytes(0, 255, 7),
    );
  });

  it('is skipped when it is not a photo', () => {
    for (const broken of [
      null,
      'photo',
      42,
      { ...entry, id: 7 },
      { ...entry, type: undefined },
      { ...entry, type: 'text/html' },
      { ...entry, width: 0 },
      { ...entry, width: 1.5 },
      { ...entry, width: '3' },
      { ...entry, height: -2 },
      { ...entry, height: undefined },
      { ...entry, data: 42 },
      { ...entry, data: '' },
      { ...entry, data: '%%%' },
    ])
      expect(importPhoto(broken)).toBeUndefined();
  });
});

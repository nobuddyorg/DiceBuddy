import { describe, expect, it } from 'vitest';

import {
  acceptEncoded,
  fitWithin,
  IMAGE_ENCODINGS,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_SIDE,
} from './imageFit';

describe('fitWithin', () => {
  it('scales an image down to 1600 pixels on its longer side, keeping its shape', () => {
    expect(MAX_IMAGE_SIDE).toBe(1600);
    expect(fitWithin(4032, 3024)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(2400, 2400)).toEqual({ width: 1600, height: 1600 });
    expect(fitWithin(1601, 1)).toEqual({ width: 1600, height: 1 });
  });

  it('never scales up', () => {
    expect(fitWithin(1600, 900)).toEqual({ width: 1600, height: 900 });
    expect(fitWithin(320, 200)).toEqual({ width: 320, height: 200 });
  });

  it('rounds to whole pixels and keeps at least one', () => {
    expect(fitWithin(3000, 1001, 1000)).toEqual({ width: 1000, height: 334 });
    expect(fitWithin(10000, 1)).toEqual({ width: 1600, height: 1 });
    expect(fitWithin(0, 0)).toEqual({ width: 1, height: 1 });
  });

  it('takes another longest side', () => {
    expect(fitWithin(800, 400, 200)).toEqual({ width: 200, height: 100 });
  });
});

describe('encoding', () => {
  it('tries WebP, then JPEG, at a quality of 0.8', () => {
    expect(IMAGE_ENCODINGS).toEqual([
      { type: 'image/webp', quality: 0.8 },
      { type: 'image/jpeg', quality: 0.8 },
    ]);
  });

  it('keeps only what came out as the type asked for, within 2 MB', () => {
    expect(MAX_IMAGE_BYTES).toBe(2_000_000);
    expect(acceptEncoded('image/webp', { type: 'image/webp', size: 1 })).toBe(
      true,
    );
    expect(
      acceptEncoded('image/webp', { type: 'image/webp', size: 2_000_000 }),
    ).toBe(true);
    // A browser that cannot write WebP hands back PNG.
    expect(acceptEncoded('image/webp', { type: 'image/png', size: 1 })).toBe(
      false,
    );
    expect(
      acceptEncoded('image/jpeg', { type: 'image/jpeg', size: 2_000_001 }),
    ).toBe(false);
  });
});

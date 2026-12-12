import { describe, expect, it } from 'vitest';

import { exportPhoto, importPhoto } from './photos';

const bytes = (...values: number[]) => new Uint8Array(values);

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

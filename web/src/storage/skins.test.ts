import { describe, expect, it } from 'vitest';

import { copySkin } from '@/appearance/customSkin';
import { WORLD_SKINS } from '@/appearance/worldSkins';

import type { SkinRecord } from './schema';
import { exportSkin, importSkin } from './skins';

const record = (overrides: Partial<SkinRecord> = {}): SkinRecord => ({
  ...copySkin(WORLD_SKINS[0], 'my-abc', 'Forge'),
  createdAt: 5,
  ...overrides,
});

const PNG = 'data:image/png;base64,AQID';

/** A record as the export file carries it, changed. */
function exported(change: Record<string, unknown> = {}): unknown {
  return { ...JSON.parse(JSON.stringify(record())), ...change };
}

describe('exportSkin', () => {
  it('carries the image as a data URL of its type', async () => {
    const image = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
    expect(await exportSkin(record({ image, scrim: 1 }), true)).toEqual({
      ...record({ scrim: 1 }),
      image: PNG,
    });
  });

  it('leaves the image out when asked to, and has none to leave out without one', async () => {
    const image = new Blob([new Uint8Array([1])], { type: 'image/png' });
    const out = await exportSkin(record({ image }), false);
    expect(out).toEqual(record());
    expect('image' in out).toBe(false);
    expect('image' in (await exportSkin(record(), true))).toBe(false);
  });
});

describe('importSkin', () => {
  it('reads back what was exported, the image as a Blob', async () => {
    expect(importSkin(exported())).toEqual(record());
    const back = importSkin(exported({ image: PNG, scrim: 1 }));
    expect(back).toMatchObject({ ...record({ scrim: 1 }) });
    expect(back?.image?.type).toBe('image/png');
    expect(
      new Uint8Array((await back?.image?.arrayBuffer()) ?? new ArrayBuffer(0)),
    ).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('drops fields it does not know', () => {
    expect(importSkin(exported({ css: 'body{}', html: '<b>' }))).toEqual(
      record(),
    );
  });

  it('takes a skin without a usable date as made at 0', () => {
    for (const createdAt of [undefined, 'yesterday', Number.NaN, Infinity])
      expect(importSkin(exported({ createdAt }))?.createdAt).toBe(0);
    expect(importSkin(exported({ createdAt: 0 }))?.createdAt).toBe(0);
  });

  it('leaves out anything but a skin made on a device that passes its checks', () => {
    expect(importSkin(null)).toBeUndefined();
    expect(importSkin('my-abc')).toBeUndefined();
    expect(importSkin(exported({ id: 'dwarf' }))).toBeUndefined();
    expect(importSkin(exported({ id: undefined }))).toBeUndefined();
    expect(importSkin(exported({ font: 'comic-sans' }))).toBeUndefined();
    expect(importSkin(exported({ pattern: '<svg/>' }))).toBeUndefined();
    expect(
      importSkin(
        // Under a full veil, so it is the image itself that is refused.
        exported({ image: 'data:image/svg+xml;base64,PHN2Zz4=', scrim: 1 }),
      ),
    ).toBeUndefined();
    // An image under a veil too thin to read the text over.
    expect(importSkin(exported({ image: PNG, scrim: 0 }))).toBeUndefined();
    expect(importSkin(exported({ scrim: 0 }))).toEqual(record({ scrim: 0 }));
  });
});

import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { toBase64Url } from '@/lib/bytes';

import { copySkin, recipeOf, type CustomSkin } from './customSkin';
import {
  encodeSkinCode,
  imageBytes,
  imageDataUrl,
  isImageDataUrl,
  MAX_CODE_LENGTH,
  MAX_FILE_LENGTH,
  MAX_IMAGE_LENGTH,
  MAX_RECIPE_BYTES,
  readSkinCode,
  readSkinFile,
  SKIN_CODE_PREFIX,
  skinFile,
} from './skinCodec';
import { WORLD_SKINS } from './worldSkins';

const [DWARF, , , COSMIC] = WORLD_SKINS;

const mine = (overrides: Partial<CustomSkin> = {}): CustomSkin => ({
  ...copySkin(DWARF, 'my-abc', 'Forge'),
  ...overrides,
});

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

/** A file's text with its parsed object changed. */
function edited(change: (file: Record<string, unknown>) => void): string {
  const file = JSON.parse(skinFile(mine())) as Record<string, unknown>;
  change(file);
  return JSON.stringify(file);
}

/** A code made by hand from any JSON, the way a hostile one would be. */
function codeOf(value: unknown): string {
  return `${SKIN_CODE_PREFIX}${toBase64Url(new Uint8Array(deflateRawSync(JSON.stringify(value))))}`;
}

describe('limits', () => {
  it('reads codes a QR code can hold, recipes of 8 kB, images of 3 MB as text', () => {
    expect(SKIN_CODE_PREFIX).toBe('DBK1');
    expect(MAX_CODE_LENGTH).toBe(2500);
    expect(MAX_RECIPE_BYTES).toBe(8192);
    expect(MAX_IMAGE_LENGTH).toBe(3_000_000);
    expect(MAX_FILE_LENGTH).toBe(3_100_000);
  });
});

describe('image data URLs', () => {
  it('takes JPEG, PNG and WebP as base64', () => {
    expect(isImageDataUrl(PNG)).toBe(true);
    expect(isImageDataUrl('data:image/jpeg;base64,/9j/4A==')).toBe(true);
    expect(isImageDataUrl('data:image/webp;base64,UklGRg==')).toBe(true);
  });

  it('takes nothing else: SVG, other types, plain text, padding in the middle, a script after it', () => {
    expect(isImageDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isImageDataUrl('data:image/gif;base64,R0lGOD==')).toBe(false);
    expect(isImageDataUrl('data:text/html;base64,PGI+')).toBe(false);
    expect(isImageDataUrl('data:image/png,iVBORw0KGgo')).toBe(false);
    expect(isImageDataUrl('data:image/png;base64,')).toBe(false);
    expect(isImageDataUrl('data:image/png;base64,iV=BO')).toBe(false);
    expect(isImageDataUrl('data:image/png;base64,iVB===')).toBe(false);
    expect(isImageDataUrl(`${PNG}"><script>`)).toBe(false);
    expect(isImageDataUrl(` ${PNG}`)).toBe(false);
    expect(isImageDataUrl(42)).toBe(false);
    expect(isImageDataUrl(undefined)).toBe(false);
  });

  it('takes one up to 3,000,000 characters long', () => {
    const head = 'data:image/png;base64,';
    expect(
      isImageDataUrl(head + 'A'.repeat(MAX_IMAGE_LENGTH - head.length)),
    ).toBe(true);
    expect(
      isImageDataUrl(head + 'A'.repeat(MAX_IMAGE_LENGTH - head.length + 1)),
    ).toBe(false);
  });

  it('turns bytes into a data URL and back', () => {
    const bytes = Uint8Array.from([0, 1, 2, 250, 255, 128]);
    const url = imageDataUrl('image/webp', bytes);
    expect(url).toBe('data:image/webp;base64,AAEC+v+A');
    expect(isImageDataUrl(url)).toBe(true);
    expect(imageBytes(url)).toEqual({ type: 'image/webp', bytes });
    expect(imageBytes(PNG).type).toBe('image/png');
  });

  it('refuses a data URL whose base64 does not decode', () => {
    expect(() => imageBytes('data:image/png;base64,A')).toThrow(
      new SyntaxError('not base64'),
    );
  });
});

describe('skin files', () => {
  it('say what they are and carry the recipe, not the id', () => {
    const file = JSON.parse(skinFile(mine())) as Record<string, unknown>;
    expect(file).toEqual({
      app: 'DiceBuddy',
      kind: 'skin',
      version: 1,
      skin: recipeOf(mine()),
    });
    expect(skinFile(mine())).toContain('\n  "kind": "skin"');
  });

  it('read back exactly, with the image when there is one', () => {
    expect(readSkinFile(skinFile(mine()))).toStrictEqual({
      ok: true,
      recipe: recipeOf(mine()),
    });
    const veiled = mine({ scrim: 1 });
    expect(readSkinFile(skinFile(veiled, PNG))).toEqual({
      ok: true,
      recipe: recipeOf(veiled),
      image: PNG,
    });
  });

  it('drop fields they do not know', () => {
    const read = readSkinFile(
      edited((file) => {
        file.extra = '<script>';
        (file.skin as Record<string, unknown>).css = 'body{}';
        (file.skin as Record<string, unknown>).id = 'my-other';
      }),
    );
    expect(read).toEqual({ ok: true, recipe: recipeOf(mine()) });
  });

  it('are refused when too big, before anything is parsed', () => {
    expect(readSkinFile(' '.repeat(MAX_FILE_LENGTH + 1))).toEqual({
      ok: false,
      error: 'size',
    });
    expect(readSkinFile(' '.repeat(MAX_FILE_LENGTH))).toEqual({
      ok: false,
      error: 'format',
    });
  });

  it('are refused when not a DiceBuddy skin file', () => {
    const format = { ok: false, error: 'format' };
    expect(readSkinFile('not json')).toEqual(format);
    expect(readSkinFile('null')).toEqual(format);
    expect(readSkinFile('"text"')).toEqual(format);
    expect(readSkinFile(edited((file) => (file.app = 'Other')))).toEqual(
      format,
    );
    expect(readSkinFile(edited((file) => (file.kind = 'export')))).toEqual(
      format,
    );
    expect(readSkinFile(edited((file) => (file.version = 2)))).toEqual(format);
    expect(readSkinFile(edited((file) => delete file.version))).toEqual(format);
  });

  it('are refused with an image that is not a raster data URL', () => {
    for (const image of [
      'data:image/svg+xml;base64,PHN2Zz4=',
      'https://example.com/a.png',
      42,
      null,
    ])
      expect(readSkinFile(edited((file) => (file.image = image)))).toEqual({
        ok: false,
        error: 'image',
      });
  });

  it('are refused with a recipe that is not one, or fails its checks', () => {
    expect(
      readSkinFile(
        edited(
          (file) =>
            ((file.skin as Record<string, unknown>).pattern =
              '<svg onload=alert(1)>'),
        ),
      ),
    ).toEqual({ ok: false, error: 'invalid' });
    expect(readSkinFile(edited((file) => delete file.skin))).toEqual({
      ok: false,
      error: 'invalid',
    });
    const unreadable = mine();
    const read = readSkinFile(
      skinFile({
        ...unreadable,
        schemes: {
          ...unreadable.schemes,
          light: { ...unreadable.schemes.light, foreground: '#ffffff' },
        },
      }),
    );
    expect(read.ok).toBe(false);
    expect(read).toMatchObject({ error: 'invalid' });
    expect(read.ok ? [] : read.issues).toContainEqual(
      expect.objectContaining({ kind: 'tokens', scheme: 'light' }),
    );
  });

  it('are refused with an image under a veil too thin for the text', () => {
    const read = readSkinFile(skinFile(mine({ scrim: 0 }), PNG));
    expect(read).toMatchObject({ ok: false, error: 'invalid' });
    expect(read.ok ? [] : read.issues).toContainEqual({
      kind: 'scrim',
      scheme: 'light',
      scrim: 0,
    });
    expect(readSkinFile(skinFile(mine({ scrim: 0 }))).ok).toBe(true);
  });
});

describe('skin codes', () => {
  it('carry the recipe, without the image, and read back exactly', async () => {
    for (const skin of [mine(), copySkin(COSMIC, 'my-x', 'Stars')]) {
      const code = await encodeSkinCode(skin);
      expect(code.startsWith('DBK1')).toBe(true);
      expect(code).toMatch(/^DBK1[A-Za-z0-9_-]+$/);
      expect(code.length).toBeLessThanOrEqual(MAX_CODE_LENGTH);
      expect(await readSkinCode(code)).toEqual({
        ok: true,
        recipe: recipeOf(skin),
      });
      expect(await readSkinCode(`  ${code}\n`)).toEqual({
        ok: true,
        recipe: recipeOf(skin),
      });
    }
  });

  it('drop fields they do not know', async () => {
    expect(
      await readSkinCode(codeOf({ ...recipeOf(mine()), id: 'x', css: '*{}' })),
    ).toEqual({ ok: true, recipe: recipeOf(mine()) });
  });

  it('are read up to 2500 characters long', async () => {
    expect(
      await readSkinCode(`DBK1${'!'.repeat(MAX_CODE_LENGTH - 4)}`),
    ).toEqual({ ok: false, error: 'format' });
    expect(
      await readSkinCode(`DBK1${'!'.repeat(MAX_CODE_LENGTH - 3)}`),
    ).toEqual({ ok: false, error: 'size' });
  });

  it('are refused when too long, before anything is unpacked', async () => {
    const code = await encodeSkinCode(mine());
    expect(
      await readSkinCode(code + 'A'.repeat(MAX_CODE_LENGTH - code.length + 1)),
    ).toEqual({ ok: false, error: 'size' });
  });

  it('are refused when they would unpack into more than a recipe', async () => {
    const bomb = codeOf({
      ...recipeOf(mine()),
      name: 'x'.repeat(MAX_RECIPE_BYTES),
    });
    expect(bomb.length).toBeLessThanOrEqual(MAX_CODE_LENGTH);
    expect(await readSkinCode(bomb)).toEqual({ ok: false, error: 'size' });
    // Exactly at the limit still unpacks: it is the recipe that is then refused.
    const padding = MAX_RECIPE_BYTES - JSON.stringify({ a: '' }).length;
    expect(await readSkinCode(codeOf({ a: 'x'.repeat(padding) }))).toEqual({
      ok: false,
      error: 'invalid',
    });
    expect(await readSkinCode(codeOf({ a: 'x'.repeat(padding + 1) }))).toEqual({
      ok: false,
      error: 'size',
    });
  });

  it('are refused when not a skin code', async () => {
    const format = { ok: false, error: 'format' };
    const code = await encodeSkinCode(mine());
    expect(await readSkinCode('')).toEqual(format);
    expect(await readSkinCode(code.replace('DBK1', 'DBK2'))).toEqual(format);
    expect(await readSkinCode('DBK1!!!')).toEqual(format);
    expect(await readSkinCode('DBK1AAAA')).toEqual(format);
    // Deflated, but not JSON; JSON, but not UTF-8.
    expect(
      await readSkinCode(
        `DBK1${toBase64Url(new Uint8Array(deflateRawSync('{not json')))}`,
      ),
    ).toEqual(format);
    expect(
      await readSkinCode(
        `DBK1${toBase64Url(new Uint8Array(deflateRawSync(Buffer.from([0x22, 0xff, 0x22]))))}`,
      ),
    ).toEqual(format);
  });

  it('are refused with a recipe that is not one, or fails its checks', async () => {
    expect(
      await readSkinCode(codeOf({ ...recipeOf(mine()), ornament: '<svg/>' })),
    ).toEqual({
      ok: false,
      error: 'invalid',
    });
    expect(await readSkinCode(codeOf(null))).toEqual({
      ok: false,
      error: 'invalid',
    });
  });
});

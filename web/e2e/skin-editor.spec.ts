import { readFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

import type { Page } from '@playwright/test';
import jsQR from 'jsqr';

import { expect, storedRecords, test } from './fixture';

/**
 * A PNG made here rather than kept as a file: `width` × `height` of a warm gradient, a few kilobytes however large,
 * so the editor has something big to scale down.
 */
function gradientPng(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bits, RGB, no interlace
  // Filter "Sub" on every row: each pixel a small step from the one before, which deflates to almost nothing.
  const row = Buffer.alloc(1 + width * 3);
  row[0] = 1;
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    const line = Buffer.from(row);
    line.set([140 + Math.round((y / height) * 80), 60, 30], 1);
    for (let x = 1; x < width; x++)
      line.set(x % 24 === 0 ? [0, 1, 1] : [0, 0, 0], 1 + x * 3);
    rows.push(line);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** What the editor stores of a skin: the record, its image read back as size and type (a Blob cannot leave the page). */
interface StoredSkin {
  id: string;
  name: string;
  font: string;
  schemes: { light: Record<string, string>; dark: Record<string, string> };
  scrim: number;
  keys: string[];
  image?: { type: string; bytes: number; width: number; height: number };
}

function storedSkins(page: Page): Promise<StoredSkin[]> {
  return page.evaluate(
    () =>
      new Promise<StoredSkin[]>((resolve, reject) => {
        const open = indexedDB.open('dicebuddy');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const database = open.result;
          const read = database
            .transaction('skins')
            .objectStore('skins')
            .getAll();
          read.onsuccess = async () => {
            database.close();
            const records = read.result as (StoredSkin & { image?: Blob })[];
            resolve(
              await Promise.all(
                records.map(async ({ image, ...skin }) => {
                  const keys = Object.keys(skin).sort();
                  if (!image) return { ...skin, keys, image: undefined };
                  const bitmap = await createImageBitmap(image);
                  return {
                    ...skin,
                    keys,
                    image: {
                      type: image.type,
                      bytes: image.size,
                      width: bitmap.width,
                      height: bitmap.height,
                    },
                  };
                }),
              ),
            );
          };
        };
      }),
  );
}

/** Opens the editor from Settings → Appearance, as a person would, and starts a skin from the dwarf world. */
async function startFromDwarf(page: Page) {
  await page.goto('settings/');
  await page.getByTestId('open-skin-editor').click();
  await expect(page).toHaveURL(/\/settings\/skins\/$/);
  await page.getByTestId('skin-start-dwarf').click();
  await expect(page.getByTestId('skin-editor')).toBeVisible();
}

/** Saves the skin open in the editor and waits until it is listed and stored. */
async function saveSkin(page: Page, name: string): Promise<string> {
  await page.getByTestId('skin-save').click();
  await expect(page.getByTestId('skin-status')).toContainText(name);
  const row = page
    .getByTestId('skin-list')
    .locator('li')
    .filter({ hasText: name });
  await expect(row).toHaveCount(1);
  const id = (await row.getAttribute('data-testid'))!.replace(
    'custom-skin-',
    '',
  );
  await expect
    .poll(async () => (await storedSkins(page)).map((skin) => skin.id))
    .toContain(id);
  return id;
}

/** A custom property as the element computes it. */
function token(page: Page, selector: string, name: string): Promise<string> {
  return page
    .locator(selector)
    .first()
    .evaluate(
      (element, property) =>
        getComputedStyle(element).getPropertyValue(property).trim(),
      name,
    );
}

test.describe('the skin editor', () => {
  test.use({ colorScheme: 'light' });

  test('a copy of a world skin with its own accent and font previews live, and is the look after a reload', async ({
    page,
  }) => {
    await startFromDwarf(page);
    await page.getByTestId('skin-name').fill('Blue forge');
    const preview = '[data-testid="skin-preview"]';
    await expect(page.locator(preview)).toHaveAttribute(
      'data-skin',
      'my-draft',
    );

    await page.getByTestId('skin-colour-accent').fill('#1d4e89');
    await expect.poll(() => token(page, preview, '--accent')).toBe('#1d4e89');
    await expect(page.getByTestId('contrast-notice')).toBeEmpty();
    await page.getByTestId('skin-font-rye').click();
    await expect
      .poll(() =>
        page
          .locator(`${preview} .skin-preview-title`)
          .evaluate((title) => getComputedStyle(title).fontFamily),
      )
      .toContain('Rye');
    // Nothing on the page itself changes while editing.
    await expect(page.locator('html')).not.toHaveAttribute('data-skin');

    const id = await saveSkin(page, 'Blue forge');
    expect(id).toMatch(/^my-[a-f0-9]{12}$/);
    const [stored] = await storedSkins(page);
    expect(stored).toMatchObject({ name: 'Blue forge', font: 'rye' });
    expect(stored.schemes.light.accent).toBe('#1d4e89');

    await page
      .getByTestId(`custom-skin-${id}`)
      .getByTestId('custom-skin-use')
      .click();
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-skin', id);
    await expect(html).toHaveAttribute('data-pick-effect', 'forge');
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('appearance') ?? ''))
      .toContain(`"skin":"${id}"`);

    await page.goto('settings/');
    await page.reload();
    await expect(html).toHaveAttribute('data-skin', id);
    expect(await token(page, 'html', '--accent')).toBe('#1d4e89');
    expect(
      await page
        .locator('h1:not(.sr-only)')
        .first()
        .evaluate((title) => getComputedStyle(title).fontFamily),
    ).toContain('Rye');
    expect(await page.locator('#skin-fonts').textContent()).toContain(
      '/skins/fonts/rye-latin-400-normal.woff2',
    );
    // Chosen next to the world skins, under the name it was given.
    const tile = page.getByTestId(`skin-${id}`);
    await expect(tile).toContainText('Blue forge');
    await expect(tile.locator('input')).toBeChecked();

    // Deleting the skin in use goes back to the app's own look.
    await page.getByTestId('open-skin-editor').click();
    await page
      .getByTestId(`custom-skin-${id}`)
      .getByTestId('custom-skin-delete')
      .click();
    await page.getByTestId('skin-delete-confirm').click();
    await expect(page.getByTestId('skin-list')).toHaveCount(0);
    await expect(html).not.toHaveAttribute('data-skin');
    await expect.poll(async () => (await storedSkins(page)).length).toBe(0);
  });

  test('an accent that would not read is warned about and moved to the nearest that does', async ({
    page,
  }) => {
    await startFromDwarf(page);
    const accent = page.getByTestId('skin-colour-accent');
    await accent.fill('#ffff00');
    const notice = page.getByTestId('contrast-notice');
    await expect(notice).toContainText('Accent');
    await expect(notice).toContainText('#ffff00');
    const moved = await accent.inputValue();
    expect(moved).not.toBe('#ffff00');
    await expect(notice).toContainText(moved);
    await expect
      .poll(() => token(page, '[data-testid="skin-preview"]', '--accent'))
      .toBe(moved);
    // Text on the dark scheme's page is its own: the light one's warning does not follow it there.
    await page
      .getByTestId('skin-scheme')
      .getByText('Dark', { exact: true })
      .click();
    await expect(notice).toBeEmpty();
  });

  test('a background image is scaled down on the device, kept, and shown under its veil', async ({
    page,
  }) => {
    await startFromDwarf(page);
    await page.getByTestId('skin-name').fill('Ember');
    const png = gradientPng(2400, 1600);
    expect(png.length).toBeLessThan(100_000);
    await page.getByTestId('skin-image-input').setInputFiles({
      name: 'ember.png',
      mimeType: 'image/png',
      buffer: png,
    });
    await expect(page.getByTestId('skin-preview-image')).toBeVisible();
    const scrim = page.getByTestId('skin-scrim');
    await expect(scrim).toHaveValue('0.7');
    await expect(scrim).toHaveAttribute('min', '0.6');
    const id = await saveSkin(page, 'Ember');
    const [stored] = await storedSkins(page);
    expect(stored.scrim).toBe(0.7);
    expect(stored.image).toMatchObject({ width: 1600, height: 1067 });
    expect(['image/webp', 'image/jpeg']).toContain(stored.image?.type);

    await page
      .getByTestId(`custom-skin-${id}`)
      .getByTestId('custom-skin-use')
      .click();
    await expect(page.locator('html')).toHaveAttribute('data-skin', id);
    await page.reload();
    const layer = page.getByTestId('skin-image');
    await expect(layer).toBeAttached();
    expect(
      await layer.evaluate((element) =>
        getComputedStyle(element).getPropertyValue('--skin-image'),
      ),
    ).toMatch(/^url\("blob:/);

    // Kept with the skin when it is edited, until removed.
    await page
      .getByTestId(`custom-skin-${id}`)
      .getByTestId('custom-skin-edit')
      .click();
    await expect(page.getByTestId('skin-preview-image')).toBeVisible();
    await page.getByTestId('skin-image-remove').click();
    await expect(page.getByTestId('skin-scrim')).toHaveCount(0);
    await page.getByTestId('skin-save').click();
    await expect
      .poll(async () => (await storedSkins(page))[0]?.image)
      .toBeUndefined();
    await expect(page.getByTestId('skin-image')).toHaveCount(0);
  });

  test('a skin goes out as a file and comes back in, image and all', async ({
    page,
  }, testInfo) => {
    await startFromDwarf(page);
    await page.getByTestId('skin-name').fill('Travelling');
    await page.getByTestId('skin-font-cinzel').click();
    await page.getByTestId('skin-image-input').setInputFiles({
      name: 'small.png',
      mimeType: 'image/png',
      buffer: gradientPng(320, 200),
    });
    await expect(page.getByTestId('skin-preview-image')).toBeVisible();
    const id = await saveSkin(page, 'Travelling');

    await page
      .getByTestId(`custom-skin-${id}`)
      .getByTestId('custom-skin-share')
      .click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('skin-share-file').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.json$/);
    const path = testInfo.outputPath('skin.json');
    await download.saveAs(path);
    const file = JSON.parse(readFileSync(path, 'utf8')) as Record<
      string,
      unknown
    >;
    expect(file).toMatchObject({ app: 'DiceBuddy', kind: 'skin', version: 1 });
    expect(file.image).toMatch(/^data:image\/(webp|jpeg);base64,/);
    expect(file.skin).not.toHaveProperty('id');
    await page.keyboard.press('Escape');

    await page.getByTestId('skin-import-file').setInputFiles(path);
    await expect(page.getByTestId('skin-status')).toContainText('Travelling');
    await expect(page.getByTestId('skin-list').locator('li')).toHaveCount(2);
    await expect.poll(async () => (await storedSkins(page)).length).toBe(2);
    const [original, copy] = await storedSkins(page);
    expect(copy.id).not.toBe(original.id);
    expect(copy).toMatchObject({
      name: 'Travelling',
      font: 'cinzel',
      schemes: original.schemes,
      scrim: original.scrim,
    });
    expect(copy.image).toMatchObject({ width: 320, height: 200 });
  });

  test('a skin goes out as a QR code, without its image, and is read back from it', async ({
    page,
  }) => {
    await startFromDwarf(page);
    await page.getByTestId('skin-name').fill('Scanned');
    await page.getByTestId('skin-colour-accent').fill('#7a1f5c');
    const id = await saveSkin(page, 'Scanned');
    await page
      .getByTestId(`custom-skin-${id}`)
      .getByTestId('custom-skin-share')
      .click();
    const qr = page.getByTestId('skin-share-code').getByTestId('qr-code');
    await expect(qr).toBeVisible();

    // Read off a screenshot, as a camera would see it.
    const shot = await qr.screenshot();
    const { width, height, data } = await page.evaluate(async (png) => {
      // Decoded here: the app's content security policy lets the page fetch nothing but its own origin.
      const bytes = Uint8Array.from(atob(png), (char) => char.charCodeAt(0));
      const bitmap = await createImageBitmap(
        new Blob([bytes], { type: 'image/png' }),
      );
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d')!;
      context.drawImage(bitmap, 0, 0);
      const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height);
      return {
        width: pixels.width,
        height: pixels.height,
        data: [...pixels.data],
      };
    }, shot.toString('base64'));
    const read = jsQR(Uint8ClampedArray.from(data), width, height);
    expect(read?.data).toMatch(/^DBK1[A-Za-z0-9_-]+$/);
    await page.keyboard.press('Escape');

    await page.getByTestId('skin-import-code-input').fill(read!.data);
    await page.getByTestId('skin-import-code-submit').click();
    await expect(page.getByTestId('skin-status')).toContainText('Scanned');
    await expect.poll(async () => (await storedSkins(page)).length).toBe(2);
    const [, copy] = await storedSkins(page);
    expect(copy.name).toBe('Scanned');
    expect(copy.schemes.light.accent).toBe('#7a1f5c');
  });

  test('a hostile skin is refused or stripped, and runs nothing', async ({
    page,
  }) => {
    const dialogs: string[] = [];
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await startFromDwarf(page);
    await page.getByTestId('skin-name').fill('Base');
    const id = await saveSkin(page, 'Base');
    await page
      .getByTestId(`custom-skin-${id}`)
      .getByTestId('custom-skin-share')
      .click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('skin-share-file').click(),
    ]);
    const good = JSON.parse(readFileSync(await download.path(), 'utf8')) as {
      skin: Record<string, unknown>;
    };
    await page.keyboard.press('Escape');

    const importText = async (text: string) => {
      await page.getByTestId('skin-import-file').setInputFiles({
        name: 'skin.json',
        mimeType: 'application/json',
        buffer: Buffer.from(text),
      });
    };
    const status = page.getByTestId('skin-status');

    // Fields it does not know are dropped, at every level.
    await importText(
      JSON.stringify({
        ...good,
        onload: 'alert(1)',
        skin: {
          ...good.skin,
          name: 'Stripped',
          css: 'body{display:none}',
          id: 'dwarf',
        },
      }),
    );
    await expect(status).toContainText('Stripped');
    await expect.poll(async () => (await storedSkins(page)).length).toBe(2);
    const stripped = (await storedSkins(page)).find(
      (skin) => skin.name === 'Stripped',
    )!;
    expect(stripped.keys).not.toContain('css');
    expect(stripped.id).toMatch(/^my-/);

    // Artwork other than the built-in sets: refused.
    await importText(
      JSON.stringify({
        ...good,
        skin: {
          ...good.skin,
          pattern:
            '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script></svg>',
        },
      }),
    );
    await expect(status).toHaveText(/can't be used/);
    // An image that is not a photo: refused.
    await importText(
      JSON.stringify({
        ...good,
        image: 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIi8+',
      }),
    );
    await expect(status).toHaveText(/image/i);
    // Far too big: refused before it is read.
    await importText(' '.repeat(3_200_000));
    await expect(status).toHaveText(/too big/i);
    // A QR code that would unpack into far more than a skin: refused.
    await page
      .getByTestId('skin-import-code-input')
      .fill(`DBK1${'A'.repeat(3000)}`);
    await page.getByTestId('skin-import-code-submit').click();
    await expect(status).toHaveText(/too big/i);

    await expect.poll(async () => (await storedSkins(page)).length).toBe(2);
    await expect(page.getByTestId('skin-list').locator('li')).toHaveCount(2);
    expect(dialogs).toEqual([]);
  });

  test('the full data export carries the skins, their images too, and brings them back', async ({
    page,
  }, testInfo) => {
    await startFromDwarf(page);
    await page.getByTestId('skin-name').fill('Kept');
    await page.getByTestId('skin-image-input').setInputFiles({
      name: 'small.png',
      mimeType: 'image/png',
      buffer: gradientPng(400, 300),
    });
    await expect(page.getByTestId('skin-preview-image')).toBeVisible();
    await saveSkin(page, 'Kept');

    await page.goto('settings/');
    await expect(page.getByTestId('export-skin-images')).toBeChecked();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-json').click(),
    ]);
    const path = testInfo.outputPath('export.json');
    await download.saveAs(path);
    const exported = JSON.parse(readFileSync(path, 'utf8')) as {
      skins: { name: string; image?: string }[];
    };
    expect(exported.skins).toHaveLength(1);
    expect(exported.skins[0].name).toBe('Kept');
    expect(exported.skins[0].image).toMatch(/^data:image\//);

    await page.getByTestId('delete-all').click();
    await page.getByTestId('delete-all-confirm').click();
    await expect(page.getByTestId('data-status')).toContainText('deleted');
    await expect.poll(async () => (await storedSkins(page)).length).toBe(0);

    await page.getByTestId('import-file').setInputFiles(path);
    await expect(page.getByTestId('data-status')).toContainText('1 skin');
    await expect.poll(async () => (await storedSkins(page)).length).toBe(1);
    expect((await storedSkins(page))[0]).toMatchObject({
      name: 'Kept',
      image: { width: 400, height: 300 },
    });
    await page.goto('settings/skins/');
    await expect(page.getByTestId('skin-list')).toContainText('Kept');
    expect(await storedRecords(page, 'skins')).toHaveLength(1);
  });
});

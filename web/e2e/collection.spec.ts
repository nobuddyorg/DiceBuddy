import { readFile } from 'node:fs/promises';
import { crc32, deflateSync } from 'node:zlib';

import type { Page } from '@playwright/test';

import {
  enableFeature,
  expect,
  storedRecords,
  test,
  whenReady,
} from './fixture';

/** A plain PNG picture of `width` × `height` pixels in one colour: a photo far larger than the app keeps. */
function picture(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bits per channel
  header[9] = 2; // RGB
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) row.set([180, 30, 40], 1 + x * 3);
  const pixels = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

interface Exported {
  sets: { name: string }[];
  dice: { name: string; setId?: string }[];
  photos?: { id: string; type: string; width: number; data: string }[];
}

/** Exports everything as JSON from Settings, with or without the photos; the file's path and what it holds. */
async function exportAll(page: Page, photos: boolean) {
  await page.goto('settings/');
  await whenReady(page);
  await page.getByTestId('export-photos').setChecked(photos);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('export-json').click(),
  ]);
  const path = (await download.path()) as string;
  return {
    path,
    data: JSON.parse(await readFile(path, 'utf8')) as Exported,
  };
}

/** Deletes everything on the device, then imports one export. */
async function startOverFrom(page: Page, path: string) {
  await page.goto('settings/');
  await whenReady(page);
  await page.getByTestId('delete-all').click();
  await page.getByTestId('delete-all-confirm').click();
  await expect(page.getByTestId('data-status')).toContainText('deleted');
  await page.getByTestId('import-file').setInputFiles(path);
  await expect(page.getByTestId('data-status')).toContainText('Imported');
}

test('a dice set with a photo is kept small, rolled by hand and travels with the export', async ({
  page,
}) => {
  // One journey across four pages, two exports and two imports.
  test.slow();
  await enableFeature(page, ['diceWorkshop', 'manualEntry']);
  await page.goto('dice/');
  await whenReady(page);

  // A set with a big photo, made smaller on the device before it is stored.
  await page.getByTestId('set-new').click();
  await page.getByTestId('set-name').fill('Ruby');
  await page.getByTestId('set-material').fill('resin');
  await page.getByTestId('set-origin').fill('Gift from Sam');
  await page.getByTestId('photo-choose').setInputFiles({
    name: 'ruby.png',
    mimeType: 'image/png',
    buffer: picture(1200, 800),
  });
  const preview = page.getByTestId('photo-preview');
  await expect(preview).toHaveAttribute('data-width', '512');
  await page.getByTestId('set-save').click();

  const set = page.getByTestId('dice-set');
  await expect(set).toContainText('Ruby');
  await set.getByTestId('set-add-d6').click();
  await set.getByTestId('set-add-d20').click();
  await expect(set.getByTestId('named-die')).toHaveCount(2);
  await expect(set).toContainText('Ruby d20');

  await expect
    .poll(async () =>
      (
        await storedRecords<{ width: number; height: number }>(page, 'photos')
      ).map(({ width, height }) => [width, height]),
    )
    .toEqual([[512, 341]]);

  // Still there after a reload, photo and all.
  await page.reload();
  await whenReady(page);
  await expect(set.getByTestId('collection-photo').first()).toBeVisible();
  await expect(set.getByTestId('collection-photo').first()).toHaveJSProperty(
    'naturalWidth',
    512,
  );
  await expect(set.getByTestId('provenance').first()).toContainText('resin');

  // The whole set picked for a roll entered by hand, its results counted for those very dice.
  await page.goto('./');
  await whenReady(page);
  await page.getByTestId('manual-switch').check();
  await page
    .getByTestId('collection-pick-select')
    .selectOption({ label: 'Ruby' });
  await page.getByTestId('manual-face-0-4').click();
  await page.getByTestId('manual-face-1-17').click();
  await page.getByTestId('manual-save').click();
  await expect(page.getByTestId('roll-total')).toHaveText('21');
  await expect
    .poll(async () => (await storedRecords(page, 'rolls')).length)
    .toBe(1);

  await page.goto('dice/');
  await whenReady(page);
  await expect(
    page.getByTestId('dice-set').getByTestId('set-summary'),
  ).toContainText('Rolls: 2');

  // Exported without and with the photos, and each brought back into an empty app.
  const plain = await exportAll(page, false);
  expect(plain.data.sets.map((s) => s.name)).toEqual(['Ruby']);
  expect(plain.data.dice.every((die) => die.setId)).toBe(true);
  expect(plain.data.photos).toBeUndefined();

  const full = await exportAll(page, true);
  expect(full.data.photos).toHaveLength(1);
  expect(full.data.photos![0]).toMatchObject({
    type: 'image/jpeg',
    width: 512,
  });
  expect(
    Buffer.from(full.data.photos![0].data, 'base64').length,
  ).toBeGreaterThan(0);

  await startOverFrom(page, plain.path);
  await page.goto('dice/');
  await whenReady(page);
  await expect(page.getByTestId('dice-set')).toContainText('Ruby d20');
  await expect(page.getByTestId('collection-photo')).toHaveCount(0);

  await startOverFrom(page, full.path);
  await page.goto('dice/');
  await whenReady(page);
  await expect(page.getByTestId('dice-set')).toContainText('Ruby d20');
  await expect(
    page.getByTestId('dice-set').getByTestId('collection-photo').first(),
  ).toBeVisible();
  await expect(page.getByTestId('set-summary')).toContainText('Rolls: 2');
});

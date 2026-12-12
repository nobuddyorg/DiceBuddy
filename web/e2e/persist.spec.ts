import type { Page } from '@playwright/test';

import { chooseLanguage, expect, test, whenReady } from './fixture';

/**
 * Taps an element and leaves the page in the same task, as fast as a page can go away after a change: a reload, or
 * `to` for a followed link. Bypasses the fixture's wait for background saves, which only goto() and reload() have.
 */
async function tapAndLeave(page: Page, testId: string, to?: string) {
  const arrived = page.waitForEvent('framenavigated');
  await page
    .evaluate(
      ({ testId, to }) => {
        document
          .querySelector<HTMLElement>(`[data-testid="${testId}"]`)
          ?.click();
        if (to) location.assign(to);
        else location.reload();
      },
      { testId, to },
    )
    // The page may be gone before the evaluation reports back.
    .catch(() => undefined);
  await arrived;
  await page.waitForLoadState('load');
  await whenReady(page);
}

// A person reloads, closes the tab or follows a link right after a change: the change must be kept (issue #73).
// Before, a save could still be waiting to commit, or still waiting for an earlier save, when the page went: lost.
test.describe('saving before the page goes away', () => {
  test('a setting survives a reload at once', async ({ page }) => {
    await page.goto('settings/');
    await expect(page.getByTestId('setting-fallacy')).not.toBeChecked();
    await tapAndLeave(page, 'setting-fallacy');
    await expect(page.getByTestId('setting-fallacy')).toBeChecked();
  });

  test('the first roll and its pool survive a reload at once', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('3d8');
    await expect(page.getByTestId('roll-button')).toBeEnabled();
    // The first roll also starts the session it goes into.
    await tapAndLeave(page, 'roll-button');
    await expect(page.getByTestId('pool-builder-input')).toHaveValue('3d8');
    await expect(page.getByTestId('roll-total')).toBeVisible();
    await page.goto('session/');
    await expect(page.getByTestId('log-entry')).toHaveCount(1);
  });

  test('a roll survives following a link at once', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
    await tapAndLeave(page, 'roll-button', 'session/');
    await expect(page.getByTestId('log-entry')).toHaveCount(2);
  });
});

// A replacing import used to clear the device first and then fail on a broken record, leaving it empty, with the
// broken record stored: every page that read it stopped loading.
test.describe('importing a broken file', () => {
  test('is refused before it changes anything, even when it replaces', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    await page.getByTestId('roll-button').click();
    await page.goto('settings/');
    await page.getByText('Replace my data').click();
    await expect(
      page.getByRole('radio', { name: 'Replace my data' }),
    ).toBeChecked();
    const broken = {
      app: 'DiceBuddy',
      schemaVersion: 3,
      settings: { lastPool: 5 },
      pools: [],
      sessions: [
        {
          id: 's1',
          name: 'Broken',
          createdAt: 1,
          kind: 'play',
          passAndPlay: false,
        },
      ],
      rolls: [{ id: 'r1', sessionId: 's1' }],
      dice: [],
      players: [],
      skins: [],
      sets: [],
    };
    await page.getByTestId('import-file').setInputFiles({
      name: 'broken.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(broken)),
    });
    await page.getByTestId('import-replace-confirm').click();
    await expect(page.getByTestId('data-status')).toHaveText(
      'The file could not be read.',
    );
    await page.goto('session/');
    await expect(page.getByTestId('log-entry')).toHaveCount(2);
  });
});

// Replacing empties the device before the file's data goes in: a tap on the wrong option must not cost everything.
test.describe('a replacing import', () => {
  const file = {
    name: 'other-device.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        app: 'DiceBuddy',
        schemaVersion: 3,
        settings: {},
        pools: [],
        sessions: [],
        rolls: [],
        dice: [],
        players: [],
        skins: [],
        sets: [],
      }),
    ),
  };

  test('asks first, and cancelling keeps everything', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
    await page.goto('settings/');
    await page.getByText('Replace my data').click();
    await page.getByTestId('import-file').setInputFiles(file);
    const dialog = page.getByTestId('import-replace-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('other-device.json');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('data-status')).toHaveText('');
    await page.goto('session/');
    await expect(page.getByTestId('log-entry')).toHaveCount(1);
  });

  test('replaces once confirmed', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
    await page.goto('settings/');
    await page.getByText('Replace my data').click();
    await page.getByTestId('import-file').setInputFiles(file);
    await page.getByTestId('import-replace-confirm').click();
    await expect(page.getByTestId('data-status')).toHaveText(
      'Imported 0 sessions with 0 rolls.',
    );
    await page.goto('session/');
    await expect(page.getByTestId('log-entry')).toHaveCount(0);
  });

  test('adding needs no question', async ({ page }) => {
    await page.goto('settings/');
    await page.getByTestId('import-file').setInputFiles(file);
    await expect(page.getByTestId('import-replace-dialog')).toBeHidden();
    await expect(page.getByTestId('data-status')).toHaveText(
      'Imported 0 sessions with 0 rolls.',
    );
  });
});

// A tab left open on an older build held its connection to the database, so the newer build's upgrade in another tab
// was blocked and that tab ran on a memory store: none of the saved rolls, and nothing it did kept.
test('a tab of an older version lets a newer one upgrade the database, and reloads into it', async ({
  page,
  context,
  baseURL,
}) => {
  await page.goto('./');
  await page.getByTestId('roll-button').click();
  await expect(page.getByTestId('roll-total')).toBeVisible();
  await page.evaluate(() => Object.assign(window, { stillTheSamePage: true }));
  const reloaded = page.waitForEvent('load');

  const newer = await context.newPage();
  await newer.goto(`${baseURL}robots.txt`);
  // What a newer build does when it opens: ask for the database at a higher version.
  const outcome = await newer.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const probe = indexedDB.open('dicebuddy');
        probe.onsuccess = () => {
          const version = probe.result.version;
          probe.result.close();
          const upgrade = indexedDB.open('dicebuddy', version + 1);
          upgrade.onblocked = () => resolve('blocked');
          upgrade.onerror = () => resolve(`failed: ${upgrade.error?.name}`);
          upgrade.onsuccess = () => {
            upgrade.result.close();
            resolve('upgraded');
          };
        };
      }),
  );
  expect(outcome).toBe('upgraded');
  await reloaded;
  expect(await page.evaluate(() => 'stillTheSamePage' in window)).toBe(false);
});

// Private windows and browsers set to block site data refuse both IndexedDB and localStorage, and say so by throwing.
test.describe('when the browser keeps no site data', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const refuse = () => {
        throw new DOMException('The operation is insecure.', 'SecurityError');
      };
      Object.defineProperty(window, 'localStorage', { get: refuse });
      Object.defineProperty(IDBFactory.prototype, 'open', { value: refuse });
    });
  });

  test('says so, and still rolls, logs the session, and changes language and theme for the visit', async ({
    page,
  }) => {
    await page.goto('./');
    await expect(page.getByTestId('storage-banner')).toHaveText(
      'This browser does not let DiceBuddy store data. Rolls are kept until you close the page.',
    );
    await page.getByTestId('pool-builder-input').fill('2d8');
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
    await page.getByTestId('roll-button').click();
    // A client-side move keeps the visit, and with it what the memory store holds.
    await page.getByTestId('nav-session').click();
    await expect(page.getByTestId('log-entry')).toHaveCount(2);
    await chooseLanguage(page, 'de');
    await expect(page.getByTestId('storage-banner')).not.toContainText(
      'This browser',
    );
    // System (light here), then Light, then Dark.
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByTestId('theme-toggle').click();
    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByTestId('settings-link').click();
    await expect(
      page.getByText(
        'Speicher ist nicht verfügbar: Daten gehen beim Schließen verloren.',
      ),
    ).toBeVisible();
  });
});

test('a full device says the roll was not saved, and still shows it', async ({
  page,
}) => {
  await page.goto('./');
  await page.getByTestId('roll-button').click();
  await expect(page.getByTestId('roll-total')).toBeVisible();
  await expect(page.getByTestId('storage-banner')).toHaveCount(0);
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException(
        'The quota has been exceeded.',
        'QuotaExceededError',
      );
    };
  });
  await page.getByTestId('roll-button').click();
  await expect(page.getByTestId('storage-banner')).toHaveText(
    'The device storage is full. New rolls could not be saved; export or delete old sessions.',
  );
  await expect(page.getByTestId('roll-total')).toBeVisible();
});

import { expect, test as base, type Page } from '@playwright/test';

import { FEATURES, type Feature } from '../src/storage/schema';

/**
 * Every test page, watched for requests that leave the app's origin: DiceBuddy promises no third party (issue #1).
 * The one exception, the STUN server of a shared session, is not an HTTP request and never shows up here.
 */
export const test = base.extend<{ foreignRequests: string[] }>({
  // Every navigation waits until the app has hydrated and loaded its saved data, so a test never types into a page React is about to replace.
  // Every navigation away from a page first lets the page's background saves finish: a reload aborts a write in flight.
  page: async ({ page }, use) => {
    const goto = page.goto.bind(page);
    page.goto = async (url, options) => {
      await settleWrites(page);
      const response = await goto(url, options);
      await whenReady(page);
      return response;
    };
    const reload = page.reload.bind(page);
    page.reload = async (options) => {
      await settleWrites(page);
      const response = await reload(options);
      await whenReady(page);
      return response;
    };
    await use(page);
  },
  foreignRequests: [
    async ({ page, baseURL }, use) => {
      const origin = new URL(baseURL ?? 'http://127.0.0.1').origin;
      const foreign: string[] = [];
      page.on('request', (request) => {
        const url = new URL(request.url());
        if (url.protocol.startsWith('http') && url.origin !== origin)
          foreign.push(request.url());
      });
      await use(foreign);
      expect(foreign, 'requests to another origin').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Resolves once the app has hydrated and loaded what this device stored. */
export async function whenReady(page: Page): Promise<void> {
  await page.locator('main[data-app-ready]').waitFor();
}

/**
 * Waits until every write the page has started on the app's database is done. The app saves in the background (a
 * setting, a roll, a die), and a reload or navigation right after would abort a transaction still running. IndexedDB
 * runs a read-write transaction only after every earlier one on the same stores has finished, so one over all stores
 * that completes means the ones before it did. Twice, a moment apart, for a save that first reads and then writes.
 * Opens nothing new: before the app has created its database there is nothing to wait for.
 */
async function settleWrites(page: Page): Promise<void> {
  if (!/^https?:/.test(page.url())) return;
  for (let round = 0; round < 2; round++) {
    if (round > 0) await page.waitForTimeout(50);
    await page
      .evaluate(
        () =>
          new Promise<void>((resolve) => {
            const done = () => resolve();
            setTimeout(done, 5_000);
            let open: IDBOpenDBRequest;
            try {
              open = indexedDB.open('dicebuddy');
            } catch {
              return done();
            }
            open.onupgradeneeded = () => open.transaction?.abort();
            open.onerror = done;
            open.onblocked = done;
            open.onsuccess = () => {
              const database = open.result;
              const stores = [...database.objectStoreNames];
              if (stores.length === 0) {
                database.close();
                return done();
              }
              const transaction = database.transaction(stores, 'readwrite');
              transaction.oncomplete = transaction.onabort = () => {
                database.close();
                done();
              };
            };
          }),
      )
      // A page that is itself navigating away has nothing left to wait for.
      .catch(() => undefined);
  }
}

/** The app's routes, relative to the base URL. */
export const ROUTES = [
  '',
  'session/',
  'calculator/',
  'calculator/sheet/',
  'dice/',
  'learn/',
  'stats/',
  'trophies/',
  'settings/',
  'settings/skins/',
  'help/',
  'privacy/',
  'table/',
  'share/',
  'overlay/',
  'timer/',
] as const;

export { FEATURES, type Feature };

/**
 * Every record of one of the app's database stores as it holds them now (the app has opened the database already).
 * The app saves in the background: tests that leave or reload a page wait for their data here first.
 */
export async function storedRecords<T = Record<string, unknown>>(
  page: Page,
  store: string,
): Promise<T[]> {
  return page.evaluate(
    (name) =>
      new Promise<T[]>((resolve) => {
        const open = indexedDB.open('dicebuddy');
        // Before the app has made its database, opening it here would make an empty one the app then fails to upgrade.
        open.onupgradeneeded = () => open.transaction?.abort();
        open.onerror = () => resolve([]);
        open.onsuccess = () => {
          const database = open.result;
          if (!database.objectStoreNames.contains(name)) {
            database.close();
            return resolve([]);
          }
          const read = database.transaction(name).objectStore(name).getAll();
          read.onerror = () => {
            database.close();
            resolve([]);
          };
          read.onsuccess = () => {
            database.close();
            resolve(read.result as T[]);
          };
        };
      }),
    store,
  );
}

/** The extras' switches as the app's database holds them now. */
async function storedFeatures(page: Page): Promise<Record<string, boolean>> {
  const [record] = await storedRecords<{
    value?: { features?: Record<string, boolean> };
  }>(page, 'settings');
  return record?.value?.features ?? {};
}

/**
 * Switches extras on through Settings → Features, as a person would: they start off. `base` is the app's address when
 * the page belongs to a context without the suite's base URL.
 */
export async function enableFeature(
  page: Page,
  features: Feature | readonly Feature[],
  base = '',
): Promise<void> {
  const list = typeof features === 'string' ? [features] : features;
  await page.goto(`${base}settings/`);
  await whenReady(page);
  // Checked, then read back after a reload: the next page load must find them stored. Settings are saved in the
  // background and a reload can cut that short, so it waits until the database holds them first.
  await expect(async () => {
    for (const feature of list)
      await page.getByTestId(`feature-${feature}`).check();
    await expect
      .poll(async () => {
        const stored = await storedFeatures(page);
        return list.every((feature) => stored[feature] === true);
      })
      .toBe(true);
    await page.reload();
    await whenReady(page);
    for (const feature of list)
      await expect(page.getByTestId(`feature-${feature}`)).toBeChecked({
        timeout: 2_000,
      });
  }).toPass();
}

/** Picks a language from the header's language menu, as a person would, and waits until the page speaks it. */
export async function chooseLanguage(page: Page, code: string): Promise<void> {
  await page.getByTestId('language-toggle').click();
  await page.getByTestId(`language-option-${code}`).click();
  await expect(page.locator('html')).toHaveAttribute('lang', code);
}

/**
 * Picks a look in Settings → Appearance, as a person would, and waits until it is stored: the next page load must
 * start in it. `scheme` sets the light/dark choice first, for the styles that come in both.
 */
export async function chooseLook(
  page: Page,
  look: { palette: string; accent?: string; scheme?: 'light' | 'dark' },
): Promise<void> {
  await page.goto('settings/');
  await whenReady(page);
  if (look.scheme)
    await page
      .getByTestId('settings-theme')
      .getByText(look.scheme === 'dark' ? /^(Dark|Dunkel)$/ : /^(Light|Hell)$/)
      .click();
  await page.getByTestId(`palette-${look.palette}`).click();
  if (look.accent) await page.getByTestId(`accent-${look.accent}`).click();
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-palette', look.palette);
  if (look.accent)
    await expect(html).toHaveAttribute('data-accent', look.accent);
  // Stored, and copied to where the head script reads it before the next first paint.
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('appearance') ?? ''))
    .toContain(`"palette":"${look.palette}"`);
}

/**
 * Settings are saved in the background: waits until the database holds what the test just chose, so a reload or
 * navigation cannot cut the write short.
 */
export async function settingsStored(
  page: Page,
  check: (settings: Record<string, unknown>) => boolean,
): Promise<void> {
  await expect
    .poll(async () => {
      const [record] = await storedRecords<{
        value?: Record<string, unknown>;
      }>(page, 'settings');
      return record?.value !== undefined && check(record.value);
    })
    .toBe(true);
}

/** Whether this browser can draw the 3D dice at all; without WebGL a roll keeps its numbers-only path. */
export async function hasWebGL(page: Page): Promise<boolean> {
  return page.evaluate(
    () => document.createElement('canvas').getContext('webgl2') !== null,
  );
}

/** Opens a sharing code's details and reads the code as text. */
export async function readCode(page: Page, testId: string): Promise<string> {
  await page.getByTestId(testId).locator('summary').click();
  return page.getByTestId(`${testId}-text`).inputValue();
}

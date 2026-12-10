import { expect, test as base, type Page } from '@playwright/test';

/**
 * Every test page, watched for requests that leave the app's origin: DiceBuddy promises no third party (issue #1).
 * The one exception, the STUN server of a shared session, is not an HTTP request and never shows up here.
 */
export const test = base.extend<{ foreignRequests: string[] }>({
  // Every navigation waits until the app has hydrated and loaded its saved data, so a test never types into a page React is about to replace.
  page: async ({ page }, use) => {
    const goto = page.goto.bind(page);
    page.goto = async (url, options) => {
      const response = await goto(url, options);
      await whenReady(page);
      return response;
    };
    const reload = page.reload.bind(page);
    page.reload = async (options) => {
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

/** The app's routes, relative to the base URL. */
export const ROUTES = [
  '',
  'session/',
  'calculator/',
  'dice/',
  'learn/',
  'stats/',
  'settings/',
  'help/',
  'privacy/',
  'table/',
  'share/',
] as const;

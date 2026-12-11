import { enableFeature, expect, test, whenReady } from './fixture';

test('switches to German and remembers it', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('language-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.getByTestId('roll-button')).toHaveText('Würfeln');
  await page.reload();
  await expect(page.getByTestId('roll-button')).toHaveText('Würfeln');
});

test('switches theme and remembers it', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  // System → light → dark: a few taps reach dark from any start.
  for (
    let tap = 0;
    tap < 3 &&
    (await page.locator('html').getAttribute('data-theme')) !== 'dark';
    tap++
  )
    await page.getByTestId('theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('the bottom bar reaches every area', async ({ page }) => {
  await enableFeature(page, ['diceWorkshop', 'learn']);
  await page.goto('./');
  for (const [id, path] of [
    ['nav-session', 'session/'],
    ['nav-calculator', 'calculator/'],
    ['nav-dice', 'dice/'],
    ['nav-learn', 'learn/'],
    ['nav-roll', ''],
  ] as const) {
    await page.getByTestId(id).click();
    await expect(page).toHaveURL(
      new RegExp(`/${path.replace('/', '\\/')}(#.*)?$`),
    );
    await expect(page.getByTestId(id)).toHaveAttribute('aria-current', 'page');
  }
});

test('the app works offline after the first visit', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Service workers under test automation are reliable in Chromium only.',
  );
  await page.goto('./');
  // Service workers exist only in a secure context: a plain-http deploy has no offline mode to test.
  test.skip(
    !(await page.evaluate(() => window.isSecureContext)),
    'No service worker outside a secure context.',
  );
  await page.evaluate(() =>
    navigator.serviceWorker.ready.then(() => undefined),
  );
  // The worker precaches every page at install; wait until it controls this page.
  await page.reload();
  await expect
    .poll(() =>
      page.evaluate(() => navigator.serviceWorker.controller !== null),
    )
    .toBe(true);
  await context.setOffline(true);
  await page.goto('calculator/');
  await expect(page.getByTestId('chances')).toBeVisible();
  await page.goto('./');
  await page.getByTestId('roll-button').click();
  await expect(page.getByTestId('roll-total')).toBeVisible();
  await context.setOffline(false);
});

test.describe('opening the app on a German phone', () => {
  test.use({ locale: 'de-DE' });

  test('shows each page in German from its first frame, and nothing moves once it is there', async ({
    page,
  }) => {
    // Two extras on: their tabs come from what the device saved, so they are there only once that is read.
    await enableFeature(page, ['diceWorkshop', 'learn']);
    // Every frame from the first one: is any English on screen (innerText leaves out what is hidden), and how far
    // does what is visible move?
    await page.addInitScript(() => {
      const opening = { english: [] as string[], shift: 0 };
      Object.assign(window, { opening });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries())
          opening.shift += (
            entry as PerformanceEntry & { value: number }
          ).value;
      }).observe({ type: 'layout-shift', buffered: true });
      const look = () => {
        const english = /\b(Your dice|Session|Calculator|Settings)\b/.exec(
          document.body?.innerText ?? '',
        );
        if (english) opening.english.push(english[0]);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    for (const route of ['', 'session/', 'settings/']) {
      await page.goto(route);
      await whenReady(page);
      await expect(page.locator('html')).not.toHaveAttribute('data-booting');
      await expect(page.getByTestId('nav-learn')).toBeVisible();
      // A moment on screen, for anything that would still move.
      await page.waitForTimeout(500);
      const opening = await page.evaluate(
        () =>
          (
            window as unknown as {
              opening: { english: string[]; shift: number };
            }
          ).opening,
      );
      expect(opening.english, `/${route}`).toEqual([]);
      expect(opening.shift, `/${route}`).toBeLessThan(0.001);
    }
  });
});

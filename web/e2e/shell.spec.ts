import { enableFeature, expect, test } from './fixture';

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

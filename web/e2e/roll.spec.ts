import { enableFeature, expect, test, whenReady } from './fixture';

// Also run against the live site after each deploy; see pages-deploy.yml.
const LIVE = { tag: '@live' };

test.describe('rolling', () => {
  test(
    'a roll shows its total and its exact odds, and lands in the session log',
    LIVE,
    async ({ page }) => {
      await page.goto('./');
      await expect(page.getByTestId('roll-empty')).toBeVisible();
      await page.getByTestId('pool-builder-input').fill('2d6');
      await page.getByTestId('roll-button').click();

      const total = Number(await page.getByTestId('roll-total').textContent());
      expect(total).toBeGreaterThanOrEqual(2);
      expect(total).toBeLessThanOrEqual(12);
      // Every 2d6 total has a chance that is a whole number of 36ths.
      const exactly = await page.getByTestId('odds-exactly').innerText();
      expect(exactly).toMatch(/\d+[.,]\d+\s?%/);
      await expect(page.getByTestId('odds-atLeast')).toBeVisible();
      await expect(page.getByTestId('odds-atMost')).toBeVisible();
      await expect(page.getByTestId('roll-announcement')).toContainText(
        String(total),
      );

      await page.getByTestId('nav-session').click();
      await expect(page.getByTestId('log-entry')).toHaveCount(1);
    },
  );

  test('a mistyped pool is explained, and the roll button waits for a valid one', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('2d1');
    await expect(page.getByTestId('pool-builder-message')).toContainText(
      '2 to 1000',
    );
    await expect(page.getByTestId('roll-button')).toBeDisabled();
    await page.getByTestId('pool-builder-input').fill('3d[1,1,2]+d8');
    await expect(page.getByTestId('roll-button')).toBeEnabled();
  });

  test('dice added with the buttons build the notation', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('pool-builder-clear').click();
    await page.getByTestId('pool-builder-add-d20').click();
    await page.getByTestId('pool-builder-add-d20').click();
    await page.getByTestId('pool-builder-add-d4').click();
    await expect(page.getByTestId('pool-builder-input')).toHaveValue(
      '2d20+1d4',
    );
  });

  test('a die added to notation with a typo keeps what was typed', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('4d6+2d8+3dd10');
    await expect(page.getByTestId('roll-button')).toBeDisabled();
    await page.getByTestId('pool-builder-add-d20').click();
    await expect(page.getByTestId('pool-builder-input')).toHaveValue(
      '4d6+2d8+3dd10+1d20',
    );
    // Once the typo is mended, the buttons go back to tidying the pool up.
    await page.getByTestId('pool-builder-input').fill('4d6+2d8+3d10+1d20');
    await page.getByTestId('pool-builder-add-d20').click();
    await expect(page.getByTestId('pool-builder-input')).toHaveValue(
      '4d6+2d8+3d10+2d20',
    );
  });

  test('a hidden roll stays covered until tapped', async ({ page }) => {
    await enableFeature(page, 'hiddenRolls');
    await page.goto('./');
    await page.getByTestId('hidden-switch').check();
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toHaveCount(0);
    await page.getByTestId('hidden-result').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
  });

  test('the pool and the rolls survive a reload', LIVE, async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('3d8');
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('pool-builder-input')).toHaveValue('3d8');
    await expect(page.getByTestId('roll-total')).toBeVisible();
  });

  // Pages also serves the site over plain http, where crypto.randomUUID, the clipboard and service workers do not exist.
  test('rolling works on a plain-http page too', async ({
    browser,
    baseURL,
    browserName,
  }) => {
    test.skip(
      !!process.env.E2E_BASE_URL || browserName !== 'chromium',
      'Needs the local server and Chromium host mapping.',
    );
    const insecure = new URL(baseURL ?? '');
    insecure.hostname = 'insecure.test';
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(insecure.href);
    await whenReady(page);
    expect(await page.evaluate(() => window.isSecureContext)).toBe(false);
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
    // No clipboard: the link is shown to copy by hand.
    await page.getByTestId('pool-builder-input').fill('4d6+2d10');
    await page.getByTestId('copy-link').click();
    await expect(page.getByTestId('toast')).toContainText(
      `Copying was not allowed. The link: ${insecure.href}?dice=4d6%2B2d10`,
    );
    await page.goto(`${insecure.href}dice/`);
    await whenReady(page);
    await page.getByTestId('feature-enable').click();
    await page.getByTestId('die-new').click();
    await page.getByTestId('die-name').fill('Blue d6');
    await page.getByTestId('die-save').click();
    await expect(page.getByTestId('named-die')).toContainText('Blue d6');
    await context.close();
  });
});

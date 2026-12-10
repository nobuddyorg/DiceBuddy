import { enableFeature, expect, FEATURES, ROUTES, test } from './fixture';

// Issue #25: every figure the app shows can explain itself – each [data-figure] carries an info button.
// One test per route: a single test over every route outgrew the 30 s test timeout as pages gained figures.
test.describe('every figure has an explanation one tap away', () => {
  test.beforeEach(async ({ page }) => {
    // Every extra on: their pages and cards show figures too.
    await enableFeature(page, FEATURES);
    await page.goto('./');
    for (let i = 0; i < 6; i++) await page.getByTestId('roll-button').click();
  });

  for (const route of ROUTES) {
    test(`on /${route}`, async ({ page }) => {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      const figures = page.locator('[data-figure]');
      const count = await figures.count();
      for (let index = 0; index < count; index++) {
        await expect(
          figures.nth(index).locator('[data-info]'),
          `figure ${index} on /${route}`,
        ).toHaveCount(1);
      }
    });
  }
});

test('an info button opens the formula and its inputs', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('roll-button').click();
  await page.getByTestId('odds-exactly').locator('[data-info]').click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('P(X =');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

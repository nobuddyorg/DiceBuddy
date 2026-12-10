import AxeBuilder from '@axe-core/playwright';

import { expect, ROUTES, test } from './fixture';

/** WCAG 2.2 AA. */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function rollOnce(page: import('@playwright/test').Page) {
  await page.goto('./');
  await page.getByTestId('roll-button').click();
  await expect(page.getByTestId('roll-total')).toBeVisible();
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`accessibility, ${theme} theme`, () => {
    test.use({ colorScheme: theme, reducedMotion: 'reduce' });

    for (const route of ROUTES) {
      test(`/${route} has no WCAG violations`, async ({ page }) => {
        // A roll first, so the pages show their results and charts, not only their empty states.
        await rollOnce(page);
        await page.goto(route);
        await page.waitForLoadState('networkidle');
        const { violations } = await new AxeBuilder({ page })
          .withTags(WCAG_TAGS)
          .analyze();
        expect(
          violations.map(
            (v) =>
              `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
          ),
        ).toEqual([]);
      });
    }
  });
}

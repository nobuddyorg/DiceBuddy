import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { enableFeature, expect, FEATURES, ROUTES, test } from './fixture';

/** WCAG 2.2 AA. */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function expectNoViolations(page: Page) {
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
}

async function rollOnce(page: Page) {
  await page.goto('./');
  await page.getByTestId('roll-button').click();
  await expect(page.getByTestId('roll-total')).toBeVisible();
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`accessibility, ${theme} theme`, () => {
    test.use({ colorScheme: theme, reducedMotion: 'reduce' });

    for (const route of ROUTES) {
      test(`/${route} has no WCAG violations`, async ({ page }) => {
        // Every extra on, so each page shows all it can; a roll first, so results and charts, not only empty states.
        await enableFeature(page, FEATURES);
        await rollOnce(page);
        await page.goto(route);
        await expectNoViolations(page);
      });
    }

    test('a big mixed set: grouped result, save hint, session and calculator have no WCAG violations', async ({
      page,
    }) => {
      await page.goto('./');
      await page.getByTestId('pool-builder-input').fill('5d6+22d100+20d20');
      await page.getByTestId('roll-button').click();
      await expect(page.getByTestId('dice-group')).toHaveCount(3);
      await expect(page.getByTestId('save-set-hint')).toBeVisible();
      await expectNoViolations(page);
      await page.goto('session/');
      await page.getByText('Show every die').click();
      await expectNoViolations(page);
      await page.goto('calculator/');
      await page.getByTestId('calc-builder-0-input').fill('5d6+22d100+20d20');
      await expectNoViolations(page);
    });

    test('a switched-off page and the extras off have no WCAG violations', async ({
      page,
    }) => {
      await rollOnce(page);
      for (const route of ['dice/', 'table/', '']) {
        await page.goto(route);
        if (route) await expect(page.getByTestId('feature-off')).toBeVisible();
        await expectNoViolations(page);
      }
    });
  });
}

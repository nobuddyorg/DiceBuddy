import type { Page } from '@playwright/test';

import { expect, test, whenReady } from './fixture';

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

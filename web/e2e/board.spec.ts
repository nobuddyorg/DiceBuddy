import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { enableFeature, expect, test } from './fixture';

/** The "Rolls" figure's number. */
const rolls = (page: Page) =>
  page.getByTestId('board-rolls').locator('.tabular');

/** How many of the canvas's pixels differ from one in its middle: a blank or unpainted canvas has none. */
async function paintedPixels(page: Page): Promise<number> {
  return page.getByTestId('board-canvas').evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const context = canvas.getContext('2d');
    if (!context || canvas.width === 0 || canvas.height === 0) return 0;
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    // The middle of the canvas, not its rounded corner, as the background to compare with.
    const middle = 4 * (Math.floor(canvas.height / 2) * canvas.width + 4);
    let painted = 0;
    for (let index = 0; index < data.length; index += 4) {
      if (
        Math.abs(data[index] - data[middle]) > 24 ||
        Math.abs(data[index + 1] - data[middle + 1]) > 24 ||
        Math.abs(data[index + 2] - data[middle + 2]) > 24
      )
        painted++;
    }
    return painted;
  });
}

/** Pixels in the accent colour's neighbourhood: balls and bars. */
async function accentPixels(page: Page): Promise<number> {
  return page.getByTestId('board-canvas').evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const probe = document.createElement('span');
    probe.style.color = 'var(--accent)';
    document.body.append(probe);
    const [r, g, b] = getComputedStyle(probe)
      .color.match(/[\d.]+/g)!
      .map(Number);
    probe.remove();
    const context = canvas.getContext('2d')!;
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let index = 0; index < data.length; index += 4) {
      if (
        Math.abs(data[index] - r) < 40 &&
        Math.abs(data[index + 1] - g) < 40 &&
        Math.abs(data[index + 2] - b) < 40
      )
        count++;
    }
    return count;
  });
}

test.describe('the dice board', () => {
  test.beforeEach(async ({ page }) => {
    await enableFeature(page, ['learn']);
  });

  test('drops 100 rolls through the pegs into the bins', async ({ page }) => {
    await page.goto('learn/');
    await expect(page.getByTestId('dice-board')).toBeVisible();
    const canvas = page.getByTestId('board-canvas');
    await expect(canvas).toBeVisible();
    // The empty board is drawn already: pegs, bins, hopper.
    await expect.poll(() => paintedPixels(page)).toBeGreaterThan(500);
    const before = await accentPixels(page);

    await page.getByTestId('board-speed').getByText('Fast').click();
    await page.getByTestId('board-drop-100').click();
    await expect(rolls(page)).toHaveText('100', {
      timeout: 20_000,
    });
    await expect(page.getByTestId('board-summary')).toContainText(
      '100 rolls of 3d6',
    );
    // Balls stacked into bars: far more of the accent than on the empty board.
    await expect.poll(() => accentPixels(page)).toBeGreaterThan(before + 500);
    await expect(page.getByTestId('board-distance')).toContainText('%');
    await expect(page.getByTestId('board-last')).not.toContainText('–');

    // The table holds the same 100 rolls, bin by bin.
    await page.getByTestId('board-chart-table-toggle').click();
    const counts = await page
      .getByTestId('board-chart')
      .locator('tbody tr td:nth-child(2)')
      .allInnerTexts();
    expect(counts).toHaveLength(16);
    expect(counts.reduce((sum, count) => sum + Number(count), 0)).toBe(100);

    await page.getByTestId('board-reset').click();
    await expect(rolls(page)).toHaveText('0');
    await expect(page.getByTestId('board-summary')).toContainText(
      'No rolls yet',
    );
  });

  test('bins a big pool and batches a thousand', async ({ page }) => {
    await page.goto('learn/');
    await page.getByTestId('board-builder-input').fill('20d20');
    await expect(page.getByTestId('board-chart')).toContainText('20d20');
    await page.getByTestId('board-drop-1000').click();
    await expect(rolls(page)).toHaveText('1,000', {
      timeout: 10_000,
    });
    await page.getByTestId('board-chart-table-toggle').click();
    const rows = page.getByTestId('board-chart').locator('tbody tr');
    // Ranges of totals, not 381 single ones.
    expect(await rows.count()).toBeLessThanOrEqual(26);
    await expect(rows.first()).toContainText('≤');
  });

  test.describe('with reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('the rolls go straight into the bars, and it is accessible', async ({
      page,
    }) => {
      await page.goto('learn/');
      await expect(page.getByTestId('board-still')).toBeVisible();
      await page.getByTestId('board-drop-10').click();
      // At once: no falling balls to wait for.
      await expect(rolls(page)).toHaveText('10');
      await expect(page.getByTestId('board-summary')).toContainText(
        '10 rolls of 3d6',
      );

      // Keyboard: the drop buttons are reachable and work with Enter.
      await page.getByTestId('board-drop-1').focus();
      await page.keyboard.press('Enter');
      await expect(rolls(page)).toHaveText('11');

      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    });
  });

  test('says one roll, not one rolls', async ({ page }) => {
    await page.goto('learn/');
    await page.getByTestId('board-drop-1').click();
    await expect(rolls(page)).toHaveText('1', { timeout: 10_000 });
    await expect(page.getByTestId('board-summary')).toContainText(
      '1 roll of 3d6 dropped.',
    );
  });

  test('speaks German', async ({ page }) => {
    await page.goto('settings/');
    await page.getByTestId('settings-language').getByText('Deutsch').click();
    await page.goto('learn/');
    await expect(page.getByTestId('learn-tabs')).toContainText('Würfelbrett');
    await expect(page.getByTestId('board-summary')).toContainText(
      'Noch keine Würfe',
    );
  });
});

import type { Locator, Page } from '@playwright/test';

import { enableFeature, expect, test } from './fixture';

/** The row of a pool's table for `total`: its exactly, at least and at most cells. */
function row(pool: Locator, total: string) {
  return pool
    .getByTestId('sheet-table')
    .locator('tbody tr')
    .filter({
      has: pool.page().getByRole('rowheader', { name: total, exact: true }),
    });
}

async function expectRow(
  pool: Locator,
  total: string,
  cells: readonly [string, string, string],
) {
  await expect(row(pool, total).locator('td')).toHaveText([...cells]);
}

/** The number of pages of a PDF, from its page objects. */
function pageCount(pdf: Buffer): number {
  return pdf.toString('latin1').match(/\/Type\s*\/Page(?!s)/g)?.length ?? 0;
}

async function openSheet(page: Page) {
  await page.goto('calculator/');
  await page.getByTestId('calc-sheet-link').click();
  await expect(page).toHaveURL(/\/calculator\/sheet\/$/);
  await expect(page.getByTestId('sheet')).toBeVisible();
}

test.describe('cheat sheets', () => {
  test('are off at first: the Calculator has no button for them', async ({
    page,
  }) => {
    await page.goto('calculator/');
    await expect(page.getByTestId('calculator-tabs')).toBeVisible();
    await expect(page.getByTestId('calc-sheet-link')).toHaveCount(0);
  });

  test('list exactly, at least and at most for each pool, and keep the sheet', async ({
    page,
  }) => {
    await enableFeature(page, 'cheatSheets');
    await openSheet(page);
    const pools = page.getByTestId('sheet-pool');
    // 2d6 to start with: 1, 2, … 6, … 1 ways in 36.
    await expect(pools).toHaveCount(1);
    const twoD6 = pools.first();
    await expect(twoD6).toContainText('2d6');
    await expect(
      twoD6.getByTestId('sheet-table').locator('tbody tr'),
    ).toHaveCount(11);
    await expectRow(twoD6, '2', ['2.8%', '100.0%', '2.8%']);
    await expectRow(twoD6, '7', ['16.7%', '58.3%', '58.3%']);
    await expectRow(twoD6, '10', ['8.3%', '16.7%', '91.7%']);
    await expectRow(twoD6, '12', ['2.8%', '2.8%', '100.0%']);
    await expect(twoD6.getByRole('img')).toBeVisible();

    await page.getByTestId('sheet-builder-input').fill('3d6');
    await page.getByTestId('sheet-add').click();
    await expect(pools).toHaveCount(2);
    // Already on it: it cannot go on twice.
    await expect(page.getByTestId('sheet-add')).toBeDisabled();
    const threeD6 = pools.nth(1);
    await expect(
      threeD6.getByTestId('sheet-table').locator('tbody tr'),
    ).toHaveCount(16);
    // 3d6: 10 or less is 108 in 216, 15 or more 20 in 216.
    await expectRow(threeD6, '10', ['12.5%', '62.5%', '50.0%']);
    await expectRow(threeD6, '15', ['4.6%', '9.3%', '95.4%']);

    // A wide pool is listed in ranges.
    await page.getByTestId('sheet-builder-input').fill('5d6+22d100+20d20');
    await page.getByTestId('sheet-add').click();
    const big = pools.nth(2);
    await expect(big).toContainText('ranges of totals');
    await expect(row(big, '1,300–1,349')).toHaveCount(1);

    // Kept for the next visit, in its order; a pool comes off again.
    await expect(async () => {
      await page.reload();
      await expect(pools).toHaveCount(3);
    }).toPass();
    await expect(pools.first()).toContainText('2d6');
    await page.getByTestId('sheet-remove').first().click();
    await expect(pools).toHaveCount(2);
    await expect(pools.first()).toContainText('3d6');

    await pools.first().locator('[data-info]').click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toContainText('P(X ≥ x)');
    await expect(dialog).toContainText('3d6');
  });

  test('take a favourite set', async ({ page }) => {
    await enableFeature(page, ['favourites', 'cheatSheets']);
    await page.goto('./');
    for (const [name, notation] of [
      ['Fireball', '8d6'],
      ['Attack', '1d20+1d4'],
    ]) {
      await page.getByTestId('pool-builder-input').fill(notation);
      await page.getByTestId('favourite-name').fill(name);
      await page.getByTestId('favourite-save').click();
      await expect(
        page.getByTestId('favourite').filter({ hasText: name }),
      ).toHaveCount(1);
    }
    await openSheet(page);
    await page.getByTestId('sheet-remove').click();
    await page
      .getByTestId('sheet-favourite')
      .filter({ hasText: 'Fireball' })
      .click();
    const pools = page.getByTestId('sheet-pool');
    await expect(pools).toHaveCount(1);
    await expect(pools.first()).toContainText('Fireball (8d6)');
    await page.getByTestId('sheet-all-favourites').click();
    await expect(pools).toHaveCount(2);
    await expect(pools.nth(1)).toContainText('Attack');
  });

  test('render to a PDF on A4 and Letter', async ({ page }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'chromium',
      'page.pdf() is a desktop Chromium feature',
    );
    await enableFeature(page, 'cheatSheets');
    await openSheet(page);
    for (const notation of ['3d6', '1d20', '4d6', '5d6+22d100+20d20']) {
      await page.getByTestId('sheet-builder-input').fill(notation);
      await page.getByTestId('sheet-add').click();
    }
    await expect(page.getByTestId('sheet-pool')).toHaveCount(5);
    for (const format of ['A4', 'Letter'] as const) {
      const pdf = await page.pdf({
        format,
        path: testInfo.outputPath(`sheet-${format}.pdf`),
      });
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
      // Five pools, each kept whole: more than one page, but not one per table row.
      const pages = pageCount(pdf);
      expect(pages).toBeGreaterThan(1);
      expect(pages).toBeLessThan(6);
    }
  });

  test('speak German', async ({ page }) => {
    await enableFeature(page, 'cheatSheets');
    await page.evaluate(() => localStorage.setItem('lang', 'de'));
    await openSheet(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Spickzettel',
    );
    const table = page.getByTestId('sheet-table').first();
    await expect(table.locator('thead th')).toHaveText([
      'Summe',
      'Genau',
      'Mindestens',
      'Höchstens',
    ]);
    await expectRow(page.getByTestId('sheet-pool').first(), '7', [
      '16,7 %',
      '58,3 %',
      '58,3 %',
    ]);
  });
});

// In the dark theme, so the print colours have something to undo.
test.describe('a printed cheat sheet', () => {
  test.use({ colorScheme: 'dark' });

  test('print without the app around them, black on white', async ({
    page,
  }) => {
    await enableFeature(page, 'cheatSheets');
    await openSheet(page);
    // The button opens the browser's print dialog, nothing else.
    await page.evaluate(() => {
      window.print = () => {
        document.body.dataset.printed = 'yes';
      };
    });
    await page.getByTestId('sheet-print').click();
    await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes');

    await page.emulateMedia({ media: 'print' });
    await expect(page.getByTestId('home-link')).toBeHidden();
    await expect(page.getByTestId('nav-calculator')).toBeHidden();
    await expect(page.getByTestId('sheet-controls')).toBeHidden();
    await expect(page.getByTestId('sheet-print')).toBeHidden();
    await expect(page.getByTestId('sheet')).toBeVisible();
    await expect(
      page.getByTestId('sheet-pool').locator('[data-info]'),
    ).toBeHidden();
    await expect(page.getByText('Show as table')).toBeHidden();
    const colours = await page.evaluate(() => ({
      page: getComputedStyle(document.documentElement).backgroundColor,
      text: getComputedStyle(document.body).color,
    }));
    expect(colours).toEqual({
      page: 'rgb(255, 255, 255)',
      text: 'rgb(0, 0, 0)',
    });
    await page.emulateMedia({ media: 'screen' });
    await expect(page.getByTestId('home-link')).toBeVisible();
  });
});

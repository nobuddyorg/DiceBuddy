import { expect, test } from './fixture';

// The set a player asked for: 5 d6, 22 d100 and 20 d20 at once. σ of its total is 137.88 (variance 19,010.42).
const SET = '5d6+22d100+20d20';
const SIGMA = 137.88;
const number = (text: string) => Number(text.replace(/[^\d.−-]/g, ''));

test.describe('a big mixed set', () => {
  test('rolls grouped by kind, and the session reads in the right units', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill(SET);
    for (let roll = 0; roll < 4; roll++) {
      await page.getByTestId('roll-button').click();
      await expect(page.getByTestId('dice-group')).toHaveCount(3);
    }

    // The result card: one group per kind with its subtotal, the subtotals adding up to the total.
    const groups = page.getByTestId('dice-group');
    await expect(groups.nth(0)).toContainText('5d6 =');
    await expect(groups.nth(1)).toContainText('22d100 =');
    await expect(groups.nth(2)).toContainText('20d20 =');
    const subtotals = await page.getByTestId('group-subtotal').allInnerTexts();
    const total = number(await page.getByTestId('roll-total').innerText());
    expect(subtotals.map(number).reduce((a, b) => a + b, 0)).toBe(total);
    await expect(page.getByTestId('group-odds')).toHaveCount(3);
    await expect(page.getByTestId('group-odds').nth(1)).toContainText(
      'or more:',
    );

    await page.getByTestId('nav-session').click();

    // The log: subtotals per kind instead of 47 faces, every face one tap away.
    const entry = page.getByTestId('log-entry').first();
    await expect(entry.getByTestId('roll-subtotals')).toHaveText(
      /^→ [\d,]+ \+ [\d,]+ \+ [\d,]+ = [\d,]+$/,
    );
    await expect(entry.getByText('22d100: [')).toBeHidden();
    await entry.getByText('Show every die').click();
    await expect(entry.getByText(/^22d100: \[/)).toBeVisible();

    // Luck: points and standard deviations, the second the first divided by σ.
    const sentence = await page.getByTestId('luck-meter-sentence').innerText();
    const match = sentence.match(
      /On average ([\d.,]+) points \(([\d.,]+) standard deviations\) (above|below) expectation/,
    );
    expect(match, sentence).not.toBeNull();
    const [points, sds] = [number(match![1]), number(match![2])];
    expect(Math.abs(sds - points / SIGMA)).toBeLessThanOrEqual(0.006);

    // Rolled vs. expected: ranges of totals, not 2,584 bars; the table follows the same ranges.
    await page.getByTestId('histogram-chart-table-toggle').click();
    const rows = page.getByTestId('histogram-chart').locator('tbody tr');
    await expect(rows).toHaveCount(23);
    await expect(rows.first().locator('th, td').first()).toHaveText('≤ 799');
    await expect(rows.nth(11).locator('th, td').first()).toHaveText(
      '1,300–1,349',
    );

    // Notable: no figures about single totals, which each have under 0.3 %.
    const notable = page.getByTestId('notable');
    await expect(page.getByTestId('notable-per-range')).toBeVisible();
    await expect(page.getByTestId('notable-streak')).toHaveCount(0);
    await expect(notable).not.toContainText('expected 0)');
    await expect(page.getByTestId('notable-most')).toContainText(
      'Most frequent range',
    );
    await expect(page.getByTestId('notable-mean')).toBeVisible();
  });

  test('the calculator answers for the set and draws it in ranges', async ({
    page,
  }) => {
    await page.goto('calculator/');
    await page.getByTestId('calc-builder-0-input').fill(SET);
    await page
      .getByTestId('question-kind')
      .getByText('Sum', { exact: true })
      .click();
    await page.getByTestId('sum-comparison').getByText('at least').click();
    await page.getByTestId('sum-value').fill('1339');
    // Symmetric around 1,338.5: exactly half of all totals are 1,339 or more.
    await expect(page.getByTestId('calc-probability-0')).toContainText('50.0%');
    await page.getByTestId('calc-chart-0-table-toggle').click();
    const rows = page.getByTestId('calc-chart-0').locator('tbody tr');
    await expect(rows).toHaveCount(23);
    await expect(rows.nth(11).locator('th, td').first()).toHaveText(
      '1,300–1,349',
    );
  });

  test('offers to save the set while favourites are off', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('2d6');
    await expect(page.getByTestId('save-set-hint')).toHaveCount(0);
    await page.getByTestId('pool-builder-input').fill(SET);
    await page.getByTestId('save-set-enable').click();
    await expect(page.getByTestId('save-set-hint')).toHaveCount(0);
    await page.getByTestId('favourite-name').fill('Big set');
    await page.getByTestId('favourite-save').click();
    await expect(page.getByTestId('favourite')).toContainText('Big set');
  });

  test('a dismissed hint stays away', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('6d6');
    await page.getByTestId('save-set-dismiss').click();
    await expect(page.getByTestId('save-set-hint')).toHaveCount(0);
    await expect(async () => {
      await page.reload();
      await expect(page.getByTestId('pool-builder-input')).toHaveValue('6d6');
      await expect(page.getByTestId('save-set-hint')).toHaveCount(0);
    }).toPass();
    await expect(page.getByTestId('favourites')).toHaveCount(0);
  });
});

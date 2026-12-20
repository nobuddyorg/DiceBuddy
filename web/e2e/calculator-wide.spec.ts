import { expect, test } from './fixture';

// The calculator on a big screen: the question reads as one sentence, and the chart, the totals table and the answers
// can be clicked to ask again. A phone keeps its own layout, which calculator.spec.ts covers on both projects.
test.describe('calculator on a big screen', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(isMobile, 'the wide layout is for big screens');
  });

  test('asks the question as one sentence', async ({ page }) => {
    await page.goto('calculator/');
    await page.getByTestId('calc-builder-0-input').fill('2d6');
    const sentence = page.getByTestId('calc-sentence');
    await expect(sentence).toContainText('chance that');
    await expect(sentence.getByTestId('calc-builder-0-input')).toBeVisible();
    await expect(sentence.getByTestId('sum-comparison')).toBeVisible();
    await expect(sentence.getByTestId('sum-value')).toBeVisible();
  });

  test('builds the pool with die buttons that show how many are in it', async ({
    page,
  }) => {
    await page.goto('calculator/');
    const input = page.getByTestId('calc-builder-0-input');
    await page.getByTestId('calc-builder-0-clear').click();
    await page.getByTestId('calc-builder-0-add-d6').click();
    await page.getByTestId('calc-builder-0-add-d6').click();
    await page.getByTestId('calc-builder-0-add-d8').click();
    await expect(input).toHaveValue('2d6+1d8');
    const badge = page.getByTestId('calc-builder-0-remove-d6');
    await expect(badge).toHaveText('2');
    await badge.click();
    await expect(input).toHaveValue('1d6+1d8');
  });

  test('clicking a bar or a row of the totals table asks about that total', async ({
    page,
  }) => {
    await page.goto('calculator/');
    await page.getByTestId('calc-builder-0-input').fill('2d6');
    await page.getByTestId('sum-comparison').getByText('at least').click();
    // The bars of 2d6 run from 2 to 12: the tenth is 11. 3 of 36 combinations reach 11.
    await page
      .getByTestId('calc-chart-0')
      .locator('svg > g > rect:first-child')
      .nth(9)
      .click({ force: true });
    await expect(page.getByTestId('sum-value')).toHaveValue('11');
    await expect(page.getByTestId('calc-probability-0')).toContainText('8.3');

    const totals = page.getByTestId('calc-totals');
    await expect(totals.locator('tr[aria-current]')).toContainText('11');
    await totals.getByRole('button', { name: 'Ask about 7' }).click();
    await expect(page.getByTestId('sum-value')).toHaveValue('7');
    // 21 of 36 combinations reach 7.
    await expect(page.getByTestId('calc-probability-0')).toContainText('58.3');
    await expect(totals.locator('tr[aria-current]')).toContainText('7');
  });

  test('two pools share one sentence, and the chart follows the pool it is switched to', async ({
    page,
  }) => {
    await page.goto('calculator/');
    await page.getByTestId('calc-builder-0-input').fill('2d6');
    await page.getByTestId('calc-add-pool').click();
    await page.getByTestId('calc-builder-1-input').fill('1d12');
    const sentence = page.getByTestId('calc-sentence');
    await expect(sentence.getByTestId('calc-builder-1-input')).toBeVisible();
    await expect(page.getByTestId('calc-compare')).toBeVisible();
    await expect(page.getByTestId('calc-chart-0')).toBeVisible();
    await page
      .getByRole('group', { name: 'Chart for' })
      .getByRole('button', { name: 'Pool B' })
      .click();
    await expect(page.getByTestId('calc-chart-1')).toBeVisible();
    await expect(page.getByTestId('calc-chart-0')).toHaveCount(0);
  });

  test('until it works: clicking a bar sets the number of rolls', async ({
    page,
  }) => {
    await page.goto('calculator/#until');
    await page.getByTestId('until-builder-input').fill('1d6');
    await page.getByTestId('sum-comparison').getByText('at least').click();
    await page.getByTestId('sum-value').fill('6');
    await page
      .getByTestId('until-chart')
      .locator('svg > g > rect:first-child')
      .nth(2)
      .click({ force: true });
    await expect(page.getByTestId('until-attempts')).toHaveValue('3');
  });

  test('which dice: Use opens the pool in Chances', async ({ page }) => {
    await page.goto('calculator/#reverse');
    await page.getByTestId('reverse-comparison').getByText('at least').click();
    await page.getByTestId('reverse-value').fill('10');
    const use = page.getByTestId('reverse-use-0');
    const pool = (await use.getAttribute('aria-label'))!
      .replace(/^Open /, '')
      .replace(/ in Chances$/, '');
    await use.click();
    await expect(page.getByTestId('chances')).toBeVisible();
    await expect(page.getByTestId('calc-builder-0-input')).toHaveValue(pool);
    await expect(page.getByTestId('sum-value')).toHaveValue('10');
  });
});

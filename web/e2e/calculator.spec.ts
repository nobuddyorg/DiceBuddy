import { expect, test } from './fixture';

test.describe('calculator', () => {
  test('answers a sum question exactly', async ({ page }) => {
    await page.goto('calculator/');
    await page.getByTestId('calc-builder-0-input').fill('2d6');
    await page
      .getByTestId('question-kind')
      .getByText('Sum', { exact: true })
      .click();
    await page.getByTestId('sum-comparison').getByText('at least').click();
    await page.getByTestId('sum-value').fill('10');
    // 6 of 36 combinations reach 10: 4+6, 5+5, 6+4, 5+6, 6+5, 6+6.
    await expect(page.getByTestId('calc-probability-0')).toContainText('16.7');
  });

  test('answers a count question with the Poisson-binomial', async ({
    page,
  }) => {
    await page.goto('calculator/');
    await page.getByTestId('calc-builder-0-input').fill('2d6');
    await page.getByTestId('question-kind').getByText('Count dice').click();
    await page.getByTestId('count-at-least').fill('1');
    await page.getByTestId('count-condition').selectOption('equals:6');
    // 1 − (5/6)² = 11/36.
    await expect(page.getByTestId('calc-probability-0')).toContainText('30.6');
  });

  test('compares pools and marks the best', async ({ page }) => {
    await page.goto('calculator/');
    await page.getByTestId('calc-builder-0-input').fill('1d20');
    await page.getByTestId('calc-add-pool').click();
    await page.getByTestId('calc-builder-1-input').fill('3d6');
    await page
      .getByTestId('question-kind')
      .getByText('Sum', { exact: true })
      .click();
    await page.getByTestId('sum-comparison').getByText('at least').click();
    await page.getByTestId('sum-value').fill('15');
    await expect(page.getByTestId('calc-compare')).toContainText('best');
  });

  test('until it works: a six on a d6 takes six rolls on average', async ({
    page,
  }) => {
    await page.goto('calculator/#until');
    await expect(page.getByTestId('until-average')).toContainText('6');
  });

  test('which dice: finds pools near a target chance', async ({ page }) => {
    await page.goto('calculator/#reverse');
    await expect(page.getByTestId('reverse-results')).toBeVisible();
  });
});

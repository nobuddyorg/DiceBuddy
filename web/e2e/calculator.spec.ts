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

  test('the count question keeps showing the face it is about when the dice change', async ({
    page,
  }) => {
    await page.goto('calculator/');
    await page.getByTestId('calc-builder-0-input').fill('2d6');
    await page.getByTestId('question-kind').getByText('Count dice').click();
    await page.getByTestId('count-at-least').fill('1');
    await page.getByTestId('count-condition').selectOption('equals:6');
    const condition = page.getByTestId('count-condition');
    // A d4 has no 6: the answer is 0 %, and the field still says = 6 rather than showing a face it was not asked about.
    await page.getByTestId('calc-builder-0-input').fill('2d4');
    await expect(page.getByTestId('calc-probability-0')).toContainText('0%');
    await expect(condition).toHaveValue('equals:6');
    await expect(condition.locator('option:checked')).toHaveText('= 6');
    await page.getByTestId('calc-builder-0-input').fill('3d[★,☐]');
    await expect(condition).toHaveValue('equals:6');
    // Picking a face the dice have answers for it.
    await condition.selectOption('symbol:★');
    // 1 − (1/2)³ = 7/8.
    await expect(page.getByTestId('calc-probability-0')).toContainText('87.5');
  });

  test('says one die, and two dice', async ({ page }) => {
    await page.goto('calculator/');
    const message = page.getByTestId('calc-builder-0-message');
    await page.getByTestId('calc-builder-0-input').fill('1d20');
    await expect(message).toHaveText('1 die');
    await page.getByTestId('question-kind').getByText('Count dice').click();
    await page.getByTestId('count-at-least').fill('1');
    await expect(page.getByTestId('calc-pool-0')).toContainText(
      'at least 1 die showing',
    );
    await page.getByTestId('calc-builder-0-input').fill('2d20');
    await expect(message).toHaveText('2 dice');
  });

  test('a custom die takes 2 to 100 faces, as its dialog says', async ({
    page,
  }) => {
    await page.goto('calculator/');
    await page.getByTestId('calc-builder-0-custom').click();
    const dialog = page.getByTestId('custom-die-dialog');
    const faces = dialog.getByTestId('custom-die-faces');
    const add = dialog.getByTestId('custom-die-add');
    for (const text of [
      '5',
      Array.from({ length: 101 }, (_, i) => i + 1).join(','),
      '1, 2000000',
    ]) {
      await faces.fill(text);
      await expect(add).toBeDisabled();
      await expect(dialog.getByRole('alert')).toBeVisible();
    }
    await faces.fill('1, 1, 2');
    await expect(add).toBeEnabled();
    await add.click();
    await expect(page.getByTestId('calc-builder-0-input')).toHaveValue(
      '3d6+1d[1,1,2]',
    );
  });

  test('dice whose totals lie too far apart are refused, not worked out until the page gives up', async ({
    page,
  }) => {
    await page.goto('calculator/');
    const input = page.getByTestId('calc-builder-0-input');
    const message = page.getByTestId('calc-builder-0-message');
    // Nine hundred thousand totals between the faces; with a hundred million the page froze, then crashed.
    await input.fill('1d[1,900000]');
    await expect(message).toContainText('lie too far apart');
    await expect(page.getByTestId('calc-probability-0')).toHaveCount(0);
    await input.fill('1d[1,2000000]');
    await expect(message).toContainText('at most a million');
    // The page still answers.
    await input.fill('3d6');
    await expect(message).toHaveText('3 dice');
    await expect(page.getByTestId('calc-probability-0')).toBeVisible();
  });

  test('number fields can be cleared and typed into, negative numbers too', async ({
    page,
  }) => {
    await page.goto('calculator/');
    await page.getByTestId('calc-builder-0-input').fill('1d6-10');
    await page.getByTestId('sum-comparison').getByText('at least').click();
    const value = page.getByTestId('sum-value');
    // Typed key by key, as a person does: before, the cleared field showed 0 at once and a lone minus was lost.
    await value.clear();
    await expect(value).toHaveValue('');
    await value.pressSequentially('-5');
    await expect(value).toHaveValue('-5');
    // At least −5 on 1d6 − 10: a 5 or a 6.
    await expect(page.getByTestId('calc-probability-0')).toContainText('33.3');
    // Leaving an empty field shows the value it still holds.
    await value.clear();
    await value.blur();
    await expect(value).toHaveValue('-5');

    await page.goto('calculator/#until');
    const attempts = page.getByTestId('until-attempts');
    await attempts.clear();
    await attempts.pressSequentially('5');
    await expect(attempts).toHaveValue('5');
    // Out of range is kept in it once the field is left.
    await attempts.fill('0');
    await attempts.blur();
    await expect(attempts).toHaveValue('1');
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

  // On a phone the pool's card pushes the full figures below the fold: the answer also stands under the question.
  test('answers right under the question, for every pool, as the question changes', async ({
    page,
  }) => {
    await page.goto('calculator/');
    await expect(page.getByTestId('calc-answer-0')).toHaveText('9.3% with 3d6');
    await page.getByTestId('sum-value').fill('18');
    await expect(page.getByTestId('calc-answer-0')).toHaveText('0.5% with 3d6');
    await page.getByTestId('calc-add-pool').click();
    await expect(page.getByTestId('calc-answer-1')).toHaveText(
      '6.0% with 2d10',
    );
    await page.getByTestId('calc-builder-0-input').fill('');
    await expect(page.getByTestId('calc-answer-0')).toHaveCount(0);
    await expect(page.getByTestId('calc-answer-1')).toBeVisible();
    // Both stand in the question's card, in view without scrolling.
    await page.getByTestId('sum-value').fill('11');
    await expect(page.getByTestId('calc-answer-1')).toBeInViewport();
  });

  test('until it works: a six on a d6 takes six rolls on average', async ({
    page,
  }) => {
    await page.goto('calculator/#until');
    await expect(
      page.getByTestId('until-average').locator('[data-figure-value]'),
    ).toHaveText('6');
  });

  test('which dice: finds pools near a target chance', async ({ page }) => {
    await page.goto('calculator/#reverse');
    await expect(page.getByTestId('reverse-results')).toBeVisible();
  });
});

import { expect, test } from './fixture';

/** Ways for 2d10 to show a sum of 2 to 20, out of 100. */
const ways2d10 = (sum: number) => (sum <= 11 ? sum - 1 : 21 - sum);

/** A whole percentage as the app writes it in English, not part of a larger number. */
const percent = (value: number) =>
  new RegExp(String.raw`(?<![\d.])${value}\.0%`);

test.describe('flat modifiers', () => {
  test('2d10+1 shows the dice and the modifier apart, with the odds of the whole total', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('2d10 + 1');
    await expect(page.getByTestId('pool-builder-modifier')).toHaveText(/\+1/);
    await page.getByTestId('roll-button').click();

    const total = Number(await page.getByTestId('roll-total').innerText());
    expect(total).toBeGreaterThanOrEqual(3);
    expect(total).toBeLessThanOrEqual(21);
    const dice = total - 1;
    await expect(page.getByTestId('roll-breakdown')).toHaveText(
      `= ${dice} + 1`,
    );
    // The chances are those of the dice alone: 2d10 shows `dice` in so many of 100 ways.
    await expect(page.getByTestId('odds-exactly')).toHaveText(
      percent(ways2d10(dice)),
    );
    let atLeast = 0;
    for (let sum = dice; sum <= 20; sum++) atLeast += ways2d10(sum);
    await expect(page.getByTestId('odds-atLeast')).toHaveText(percent(atLeast));
    await expect(page.getByTestId('roll-announcement')).toContainText(
      `+ 1. Total ${total}`,
    );

    // The session log keeps the modifier apart too, read back from the store.
    await page.goto('session/');
    await expect(page.getByTestId('roll-faces')).toHaveText(
      new RegExp(String.raw`^\[\d+, \d+\] \+ 1 = ${total}$`),
    );
  });

  test('a minus works the same way', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('1d20-2');
    await page.getByTestId('roll-button').click();
    const total = Number(await page.getByTestId('roll-total').innerText());
    await expect(page.getByTestId('roll-breakdown')).toHaveText(
      `= ${total + 2} − 2`,
    );
    await expect(page.getByTestId('odds-exactly')).toHaveText(percent(5));
  });

  test('a modifier on symbol dice is refused, saying why', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('2d[★,☐]+1');
    await expect(page.getByTestId('pool-builder-message')).toContainText(
      'Dice with symbols have no total',
    );
    await expect(page.getByTestId('roll-button')).toBeDisabled();
  });

  test('the calculator counts the modifier into the sum', async ({ page }) => {
    await page.goto('calculator/');
    await page.getByTestId('calc-builder-0-input').fill('2d6+3');
    await page
      .getByTestId('question-kind')
      .getByText('Sum', { exact: true })
      .click();
    await page.getByTestId('sum-comparison').getByText('at least').click();
    await page.getByTestId('sum-value').fill('13');
    // 2d6+3 ≥ 13 is 2d6 ≥ 10: 6 of 36.
    await expect(page.getByTestId('calc-probability-0')).toContainText('16.7');
  });
});

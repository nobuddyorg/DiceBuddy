import { expect, test } from './fixture';

/** Ways for 1d20 less 1d4 to come to `total`, out of 80. */
const ways1d20Minus1d4 = (total: number) => {
  let ways = 0;
  for (let d4 = 1; d4 <= 4; d4++)
    if (total + d4 >= 1 && total + d4 <= 20) ways++;
  return ways;
};

/** A chance as the app writes it in English with one decimal (3.8%), not part of a larger number. */
const percent = (probability: number) =>
  new RegExp(
    String.raw`(?<![\d.])${new Intl.NumberFormat('en', {
      style: 'percent',
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })
      .format(probability)
      .replace('.', String.raw`\.`)}`,
  );

test.describe('dice taken away', () => {
  test('1d20-1d4 shows the d4 with its minus sign, and the odds of the whole total', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('1d20 - 1d4');
    await expect(page.getByTestId('pool-builder-message')).toHaveText('2 dice');
    await page.getByTestId('roll-button').click();

    // One group per kind of die: the d4 is taken away, its subtotal negative.
    const groups = page.getByTestId('dice-group');
    await expect(groups).toHaveCount(2);
    await expect(groups.nth(1)).toContainText('−1d4 = −');
    const subtotals = await page.getByTestId('group-subtotal').allInnerTexts();
    const [d20, d4] = subtotals.map((text) =>
      Number(text.replace('=', '').replace('−', '-').trim()),
    );
    expect(d20).toBeGreaterThanOrEqual(1);
    expect(d20).toBeLessThanOrEqual(20);
    expect(d4).toBeGreaterThanOrEqual(-4);
    expect(d4).toBeLessThanOrEqual(-1);

    const total = d20 + d4;
    await expect(page.getByTestId('roll-total')).toHaveText(String(total));
    await expect(page.getByTestId('odds-exactly')).toHaveText(
      percent(ways1d20Minus1d4(total) / 80),
    );
    let atLeast = 0;
    for (let sum = total; sum <= 19; sum++) atLeast += ways1d20Minus1d4(sum);
    await expect(page.getByTestId('odds-atLeast')).toHaveText(
      percent(atLeast / 80),
    );
    await expect(page.getByTestId('roll-announcement')).toContainText(
      `${d20}, ${d4 === 0 ? 0 : `−${-d4}`}. Total ${total}`,
    );

    // The session log takes the d4 away too, read back from the store.
    await page.goto('session/');
    await expect(page.getByTestId('roll-subtotals')).toHaveText(
      `→ ${d20} − ${-d4} = ${total}`,
    );
  });

  test('a die alone can be taken away: every total below zero', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('-d6');
    await page.getByTestId('roll-button').click();
    const total = Number(
      (await page.getByTestId('roll-total').innerText()).replace('−', '-'),
    );
    expect(total).toBeGreaterThanOrEqual(-6);
    expect(total).toBeLessThanOrEqual(-1);
    await expect(page.getByTestId('odds-exactly')).toHaveText(percent(1 / 6));
  });

  test('symbol dice are not taken away, saying why', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('2d6-1d[★,☐]');
    await expect(page.getByTestId('pool-builder-message')).toContainText(
      'no dice can be taken away',
    );
    await expect(page.getByTestId('roll-button')).toBeDisabled();
  });

  test('the calculator takes the die away in the sum', async ({ page }) => {
    await page.goto('calculator/');
    await page.getByTestId('calc-builder-0-input').fill('1d20-1d4');
    await page
      .getByTestId('question-kind')
      .getByText('Sum', { exact: true })
      .click();
    await page.getByTestId('sum-comparison').getByText('at most').click();
    await page.getByTestId('sum-value').fill('-1');
    // Below zero only when the d4 beats the d20: 0 + 1 + 2 + 3 of 80 pairs.
    await expect(page.getByTestId('calc-probability-0')).toContainText('7.5');
  });
});

import { enableFeature, expect, test } from './fixture';

test('a named die can be rolled by name and jailed', async ({ page }) => {
  await enableFeature(page, 'diceWorkshop');
  await page.goto('dice/');
  await page.getByTestId('die-new').click();
  await page.getByTestId('die-name').fill('Red d20');
  await page.getByTestId('die-save').click();
  await expect(page.getByTestId('named-die')).toContainText('Red d20');

  await page.goto('./');
  await page.getByTestId('pool-builder-input').fill('2{Red d20}');
  await page.getByTestId('roll-button').click();
  await expect(page.getByTestId('roll-total')).toBeVisible();

  await page.goto('dice/');
  await page.getByTestId('jail-toggle').click();
  await expect(page.getByTestId('jail-bars')).toBeVisible();
  await page.goto('./');
  await page.getByTestId('pool-builder-input').fill('1{Red d20}');
  await expect(page.getByTestId('pool-builder-message')).toContainText(
    'dice jail',
  );
});

test('the test bench says how many rolls it needs, then gives a verdict', async ({
  page,
}) => {
  await enableFeature(page, 'diceWorkshop');
  await page.goto('dice/#bench');
  await expect(page.getByTestId('bench-required')).toContainText(/\d/);
  // A perfectly even record of 60 d6 rolls: ten of each face.
  for (let round = 0; round < 10; round++)
    for (let face = 1; face <= 6; face++)
      await page.getByTestId(`bench-face-${face}`).click();
  await expect(page.getByTestId('bench-verdict')).toBeVisible();
});

test('a die far off fair gets its tiny p-value, never "p = 0"', async ({
  page,
}) => {
  await enableFeature(page, 'diceWorkshop');
  await page.goto('dice/#bench');
  // 25 sixes in 60 rolls: p is about 0.00004, which three decimals would round to 0.
  for (let roll = 0; roll < 60; roll++)
    await page
      .getByTestId(`bench-face-${roll < 25 ? 6 : (roll % 5) + 1}`)
      .click();
  const verdict = page.getByTestId('bench-verdict');
  await expect(verdict).toContainText('6 comes up too often');
  await expect(verdict).toContainText(/p = 0\.0000\d\)/);
});

test('the law of large numbers runs from a seed', async ({ page }) => {
  await enableFeature(page, 'learn');
  await page.goto('learn/#lln');
  await page.getByTestId('lln-limit').selectOption('100');
  await page.getByTestId('lln-start').click();
  await expect(page.getByTestId('lln-results')).toContainText('100', {
    timeout: 15_000,
  });
  await expect(page.getByTestId('simulated-label')).toBeVisible();
});

test('the law of large numbers runs through when two points are a rounding step apart', async ({
  page,
}) => {
  // Seed 549615 makes the first two deviations differ in the last bit only; the chart's ticks once looped forever on it.
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await enableFeature(page, 'learn');
  await page.goto('learn/#lln');
  await page.getByTestId('lln-limit').selectOption('100');
  await page.getByTestId('lln-seed').fill('549615');
  await page.getByTestId('lln-start').click();
  await expect(page.getByTestId('lln-results')).toContainText('100 of 100', {
    timeout: 15_000,
  });
  expect(errors).toEqual([]);
});

import type { NamedDieRecord } from '../src/storage/schema';

import { expectNoViolations } from './axe';
import { enableFeature, expect, storedRecords, test } from './fixture';

test('a riskier d6 is kept with one tap, survives a reload and rolls', async ({
  page,
}) => {
  await enableFeature(page, 'diceWorkshop');
  await page.goto('dice/#forge');
  const swing = page.getByTestId('forge-swing');
  await expect(swing.getByTestId('face-tiles').locator('li')).toHaveText([
    '-1',
    '0',
    '1',
    '6',
    '7',
    '8',
  ]);
  await expect(swing.getByTestId('forge-mean')).toContainText('3.5');
  await expect(swing.getByTestId('forge-sd')).toContainText('±3.59');
  await expect(swing.getByTestId('forge-comparison')).toHaveText(
    'Same average as a d6 · more risk',
  );

  // Two quick taps make one die.
  await swing.getByTestId('forge-keep').dblclick();
  await expect(swing.getByTestId('forge-keep')).toHaveText('In my dice ✓');
  await page.reload();
  expect(
    (await storedRecords<NamedDieRecord>(page, 'dice')).map((die) => ({
      name: die.name,
      faces: die.faces,
    })),
  ).toEqual([{ name: 'Swing d6', faces: [-1, 0, 1, 6, 7, 8] }]);

  await swing.getByTestId('forge-roll').click();
  await expect(page.getByTestId('pool-builder-input')).toHaveValue(
    '1{Swing d6}',
  );
  await page.getByTestId('roll-button').click();
  await expect(page.getByTestId('roll-total')).toHaveText(/^[-−]?[0-8]$/);
});

test('every standard die can be re-made', async ({ page }) => {
  await enableFeature(page, 'diceWorkshop');
  await page.goto('dice/#forge');
  await page
    .getByTestId('forge-base')
    .getByText('d20', { exact: true })
    .click();
  const jackpot = page.getByTestId('forge-jackpot');
  await expect(jackpot.getByTestId('face-tiles').locator('li')).toHaveText([
    '0×19',
    '210',
  ]);
  await expect(jackpot.getByTestId('forge-comparison')).toHaveText(
    'Same average as a d20 · more risk',
  );
});

test('no figure breaks over two lines, whatever the phone', async ({
  page,
}) => {
  await enableFeature(page, 'diceWorkshop');
  await page.goto('dice/#forge');
  await page
    .getByTestId('forge-base')
    .getByText('d20', { exact: true })
    .click();
  // 300: the narrowest phone, less a scrollbar.
  for (const width of [300, 320, 360, 390, 412, 480, 640]) {
    await page.setViewportSize({ width, height: 800 });
    const broken = await page
      .locator('[data-figure-value]')
      .evaluateAll((values) =>
        values
          .filter((value) => {
            const range = document.createRange();
            range.selectNodeContents(value);
            const tops = [...range.getClientRects()].map((r) => r.top);
            return new Set(tops).size !== 1;
          })
          .map((value) => value.textContent),
      );
    expect({ width, broken }).toEqual({ width, broken: [] });
  }
});

test('a yes-or-no die rolls its words', async ({ page }) => {
  await enableFeature(page, 'diceWorkshop');
  await page.goto('dice/#forge');
  const yesNo = page.getByTestId('forge-yesNo');
  await expect(yesNo.getByTestId('face-tiles')).toContainText('Yes');
  await expect(yesNo.getByTestId('face-tiles')).toContainText('50.0%');
  await yesNo.getByTestId('forge-keep').click();
  await yesNo.getByTestId('forge-roll').click();
  await page.getByTestId('roll-button').click();
  await expect(page.locator('.die-tile').first()).toHaveText(/^(Yes|No)$/);
  // One figure, the chance of the word it shows; nothing about the word it does not.
  const figures = page.getByTestId('roll-result').locator('[data-figure]');
  await expect(figures).toHaveCount(1);
  await expect(figures).toContainText('50.0%');
});

test('a die of your own is forged face by face, from a ready-made one or from scratch', async ({
  page,
}) => {
  await enableFeature(page, 'diceWorkshop');
  await page.goto('dice/#forge');

  // From a ready-made one: one word changed, one more added.
  await page.getByTestId('forge-maybe').getByTestId('forge-change').click();
  await expect(page.getByTestId('die-name')).toHaveValue('Yes, no, maybe');
  await page.getByTestId('die-name').fill('Chores');
  await page.getByTestId('die-face-1').fill('');
  // Typed key by key: the space on the way to the second word stays.
  await page.getByTestId('die-face-1').pressSequentially('Wash up, now');
  await page.getByTestId('die-face-more').click();
  await page.getByTestId('die-face-4').fill('Cook');
  await expect(page.getByTestId('die-faces')).toHaveValue(
    'Wash up now, No, Maybe, Cook',
  );
  await page.getByTestId('die-save').click();
  await expect(page.getByTestId('forge-done')).toContainText('Chores');

  // From scratch: numbers, with the average and the risk as they are typed.
  await page.getByTestId('forge-new').click();
  await page.getByTestId('die-name').fill('Mine');
  await page.getByTestId('die-faces').fill('1, 2, 3, 4');
  await page.getByTestId('die-face-4').fill('10');
  await expect(page.getByTestId('forge-comparison')).toHaveText(
    'Higher average than a d4 · more risk',
  );
  await page.getByTestId('die-face-less').click();
  await expect(page.getByTestId('die-face-4')).toHaveCount(0);
  await page.getByTestId('die-face-3').fill('');
  await expect(page.getByTestId('die-save')).toBeDisabled();
  await page.getByTestId('die-face-3').fill('★');
  await expect(page.getByTestId('forge-comparison')).toHaveCount(0);
  await page.getByTestId('die-save').click();

  await expect(page.getByTestId('forge-done')).toContainText('Mine');
  await expect
    .poll(async () =>
      (await storedRecords<NamedDieRecord>(page, 'dice'))
        .map((die) => [die.name, die.faces])
        .sort(),
    )
    .toEqual([
      ['Chores', ['Wash up now', 'No', 'Maybe', 'Cook']],
      ['Mine', [1, 2, '★']],
    ]);
  await page.getByTestId('forge-done-roll').click();
  await expect(page.getByTestId('pool-builder-input')).toHaveValue('1{Mine}');
});

test('the custom die dialog leads to the forge, which can be switched on there', async ({
  page,
}) => {
  await page.goto('./');
  await page.getByTestId('pool-builder-custom').click();
  await page.getByTestId('custom-die-forge').click();
  await page.getByTestId('feature-enable').click();
  await expect(page.getByTestId('forge')).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const)
  test(`the forge and its editor have no WCAG violations (${scheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await enableFeature(page, 'diceWorkshop');
    await page.goto('dice/#forge');
    await page.getByTestId('forge-swing').getByTestId('forge-keep').click();
    await expect(page.getByTestId('forge-roll')).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await expectNoViolations(page);
    await page.getByTestId('forge-new').click();
    await expect(page.getByTestId('die-editor')).toBeVisible();
    await expectNoViolations(page);
  });

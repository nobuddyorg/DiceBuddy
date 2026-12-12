import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { enableFeature, expect, test } from './fixture';

const LAB = [
  'oddslab-versus',
  'oddslab-fewest',
  'oddslab-reach',
  'oddslab-tries',
  'oddslab-fingerprint',
];

/** Every figure inside `section` has its explanation, and the first one opens with its formula. */
async function expectExplained(page: Page, section: string) {
  const figures = page.getByTestId(section).locator('[data-figure]');
  const count = await figures.count();
  expect(count).toBeGreaterThan(0);
  for (let index = 0; index < count; index++)
    await expect(figures.nth(index).locator('[data-info]')).toHaveCount(1);
}

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map(
      (v) =>
        `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
    ),
  ).toEqual([]);
}

test.describe('odds lab', () => {
  test('is off at first: the Calculator shows none of it', async ({ page }) => {
    await page.goto('calculator/?vs=3d6:2d10');
    await expect(page.getByTestId('calc-pool-1')).toBeVisible();
    await expect(page.getByTestId('calc-builder-1-input')).toHaveValue('2d10');
    for (const route of [
      'calculator/',
      'calculator/#until',
      'calculator/#reverse',
    ]) {
      await page.goto(route);
      await expect(page.getByTestId('calculator-tabs')).toBeVisible();
      for (const section of LAB)
        await expect(page.getByTestId(section)).toHaveCount(0);
    }
    await page.getByTestId('palette-button').click();
    await page.getByTestId('palette-input').fill('3d6 vs 2d10');
    await expect(page.getByTestId('palette-option').first()).not.toContainText(
      'Head to head',
    );
  });

  test('puts two pools head to head, exactly', async ({ page }) => {
    await enableFeature(page, 'oddsLab');
    await page.goto('calculator/');
    await page.getByTestId('calc-builder-0-input').fill('3d6');
    await expect(page.getByTestId('oddslab-versus')).toHaveCount(0);
    await page.getByTestId('calc-add-pool').click();
    await page.getByTestId('calc-builder-1-input').fill('2d10');
    const versus = page.getByTestId('oddslab-versus');
    // 509, 91 and 600 of the 1,200 equally likely pairs of totals.
    await expect(versus.getByTestId('oddslab-versus-win')).toContainText(
      '42.4',
    );
    await expect(versus.getByTestId('oddslab-versus-tie')).toContainText('7.6');
    await expect(versus.getByTestId('oddslab-versus-loss')).toContainText(
      '50.0',
    );
    await expect(
      versus
        .getByTestId('oddslab-versus-margin')
        .locator('[data-figure-value]'),
    ).toHaveText('−0.5');
    await expect(versus.getByTestId('oddslab-versus-chart')).toBeVisible();
    await expectExplained(page, 'oddslab-versus');

    await versus
      .getByTestId('oddslab-versus-win')
      .locator('[data-info]')
      .click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toContainText('P(A > B)');
    await expect(dialog).toContainText('2d10');
    await page.keyboard.press('Escape');

    // A third pool: the pairs to choose from.
    await page.getByTestId('calc-add-pool').click();
    await page.getByTestId('calc-builder-2-input').fill('3d6');
    const pairs = versus.getByTestId('oddslab-versus-pair');
    await pairs.getByText('A vs C').click();
    // Σ P(3d6 = x)² = 4,332 / 46,656.
    await expect(versus.getByTestId('oddslab-versus-tie')).toContainText('9.3');
    await expect(
      versus
        .getByTestId('oddslab-versus-margin')
        .locator('[data-figure-value]'),
    ).toHaveText('0');
  });

  test('handles big pools without writing out the margin', async ({ page }) => {
    await enableFeature(page, 'oddsLab');
    await page.goto('calculator/?vs=100d100:100d100');
    const versus = page.getByTestId('oddslab-versus');
    await expect(
      versus
        .getByTestId('oddslab-versus-margin')
        .locator('[data-figure-value]'),
    ).toHaveText('0');
    // Two equal pools: the same chance to win either way. The values, not the whole figures, whose text ends in the
    // info button's "i"; each waits until it shows a number.
    const value = (testId: string) =>
      versus.getByTestId(testId).locator('[data-figure-value]');
    // Read together and asked again until both hold a number: the pools are worked out in the background, so a
    // value read once can catch the moment it is redrawn.
    await expect
      .poll(async () => {
        const [win, loss] = await Promise.all([
          value('oddslab-versus-win').textContent(),
          value('oddslab-versus-loss').textContent(),
        ]);
        return /\d/.test(win ?? '') && win === loss;
      })
      .toBe(true);
    await expect(versus.getByTestId('oddslab-versus-chart')).toBeVisible();
  });

  test("draws a pool's fingerprint and lays pools over each other", async ({
    page,
  }) => {
    await enableFeature(page, 'oddsLab');
    await page.goto('calculator/');
    await page.getByTestId('calc-builder-0-input').fill('3d6');
    const card = page.getByTestId('oddslab-fingerprint');
    const cell = (row: string, pool: number) =>
      card.getByTestId(`fingerprint-${row}-${pool}`);
    // 3d6: mean 3 · 3.5, variance 3 · 35/12, symmetric, kurtosis −6 · 37 / (5 · 3 · 35), 10 and 11 both 27/216.
    await expect(cell('mean', 0)).toHaveText('10.5');
    await expect(cell('sd', 0)).toHaveText('2.96');
    await expect(cell('skewness', 0)).toHaveText('0');
    await expect(cell('kurtosis', 0)).toHaveText('−0.423');
    await expect(cell('entropy', 0)).toHaveText('3.6 bits');
    await expect(cell('mode', 0)).toHaveText('10–11');
    await expect(cell('median', 0)).toHaveText('10');
    // P(X ≤ 5) = 10/216 < 5 % ≤ P(X ≤ 6) = 20/216; P(X ≤ 14) = 196/216 < 95 % ≤ P(X ≤ 15) = 206/216.
    await expect(cell('p5', 0)).toHaveText('6');
    await expect(cell('p95', 0)).toHaveText('15');
    // One pool: nothing to lay over it.
    await expect(card.getByTestId('fingerprint-chart')).toHaveCount(0);
    await expectExplained(page, 'oddslab-fingerprint');
    await card
      .getByTestId('fingerprint-kurtosis')
      .locator('[data-info]')
      .click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toContainText('σ⁴ − 3');
    await expect(dialog).toContainText('Pool A (3d6)');
    await page.keyboard.press('Escape');

    await page.getByTestId('calc-add-pool').click();
    await page.getByTestId('calc-builder-1-input').fill('2d10');
    await expect(cell('mean', 1)).toHaveText('11');
    await expect(cell('mode', 1)).toHaveText('11');
    await expect(cell('kurtosis', 1)).toHaveText('−0.612');
    await expect(card.getByTestId('fingerprint-chart')).toBeVisible();
    await expect(card.getByTestId('fingerprint-chart')).toContainText(
      'Pool B: 2d10',
    );
    await card.getByTestId('fingerprint-chart-table-toggle').click();
    // 2 to 20, a row per total: 2d6's 20 is 1 in 100 for 2d10 and impossible for 3d6.
    const lastRow = card
      .getByTestId('fingerprint-chart')
      .locator('tbody tr')
      .last();
    await expect(lastRow).toContainText('20');
    await expect(lastRow).toContainText('1.0%');
    await expect(lastRow).toContainText('–');

    // A symbol pool has no total: it is left out, with a note.
    await page.getByTestId('calc-add-pool').click();
    await page.getByTestId('calc-builder-2-input').fill('2d[★,☐]');
    await expect(card).toContainText('left out');
    await expect(cell('mean', 2)).toHaveCount(0);
  });

  test('fingerprints a big mixed set exactly', async ({ page }) => {
    await enableFeature(page, 'oddsLab');
    await page.goto('calculator/?vs=5d6%2B22d100%2B20d20:3d6');
    const card = page.getByTestId('oddslab-fingerprint');
    // Symmetric around 17.5 + 1,111 + 210: the two middle totals tie.
    await expect(card.getByTestId('fingerprint-mean-0')).toHaveText('1,338.5');
    await expect(card.getByTestId('fingerprint-mode-0')).toHaveText(
      '1,338–1,339',
    );
    await expect(card.getByTestId('fingerprint-median-0')).toHaveText('1,338');
    await expect(card.getByTestId('fingerprint-skewness-0')).toHaveText('0');
    const chart = card.getByTestId('fingerprint-chart');
    await expect(chart).toBeVisible();
    await chart.getByTestId('fingerprint-chart-table-toggle').click();
    // Ranges of fifty totals from 0, so 3d6 is a point too, not a spike off the scale.
    await expect(chart.locator('tbody tr').first()).toContainText('0–49');
  });

  test('finds the fewest dice and the reachable total', async ({ page }) => {
    await enableFeature(page, 'oddsLab');
    await page.goto('calculator/#reverse');
    await page.getByTestId('reverse-comparison').getByText('at least').click();
    await page.getByTestId('reverse-value').fill('20');
    await page.getByTestId('reverse-target').fill('90');
    const fewest = page.getByTestId('oddslab-fewest');
    await fewest.getByRole('button', { name: 'd6', exact: true }).click();
    await expect(fewest.getByTestId('oddslab-fewest-needed')).toContainText(
      '8d6',
    );
    await expect(fewest.getByTestId('oddslab-fewest-chance')).toContainText(
      '96.1',
    );
    await expect(fewest.getByTestId('oddslab-fewest-fewer')).toContainText(
      '86.3',
    );
    await expect(fewest.getByTestId('oddslab-fewest-cap')).toContainText('100');
    await expectExplained(page, 'oddslab-fewest');

    await page.getByTestId('oddslab-fewest-die').fill('d1000');
    await expect(fewest.getByTestId('oddslab-fewest-cap')).toContainText('10');
    await page.getByTestId('oddslab-fewest-die').fill('3d6');
    await expect(fewest.getByTestId('oddslab-fewest-problem')).toBeVisible();
    await page.getByTestId('reverse-value').fill('1000');
    await page.getByTestId('oddslab-fewest-die').fill('d6');
    await expect(fewest.getByTestId('oddslab-fewest-needed')).toContainText(
      'Not with 100d6 or fewer',
    );

    const reach = page.getByTestId('oddslab-reach');
    await page.getByTestId('oddslab-reach-builder-input').fill('3d6');
    // 49 in 54 of 3d6 rolls make 7 or more; 8 or more is down to 181 in 216.
    await expect(
      reach.getByTestId('oddslab-reach-total').locator('[data-figure-value]'),
    ).toHaveText('7');
    await expect(reach.getByTestId('oddslab-reach-chance')).toContainText(
      '90.7',
    );
    await expect(reach.getByTestId('oddslab-reach-next')).toContainText('83.8');
    await page.getByTestId('reverse-comparison').getByText('at most').click();
    await expect(
      reach.getByTestId('oddslab-reach-total').locator('[data-figure-value]'),
    ).toHaveText('14');
    await expectExplained(page, 'oddslab-reach');
    await page.getByTestId('reverse-comparison').getByText('exactly').click();
    await expect(reach.getByTestId('oddslab-reach-total')).toHaveCount(0);
  });

  test('counts several hits over many rolls', async ({ page }) => {
    await enableFeature(page, 'oddsLab');
    await page.goto('calculator/#until');
    // A six on 1d6, ten rolls, two hits wanted.
    await page.getByTestId('until-attempts').fill('10');
    const tries = page.getByTestId('oddslab-tries');
    await expect(tries).toContainText('Several hits in 10 rolls');
    await tries.getByTestId('oddslab-tries-hits').fill('2');
    await expect(tries.getByTestId('oddslab-tries-at-least')).toContainText(
      '51.5',
    );
    await expect(tries.getByTestId('oddslab-tries-exactly')).toContainText(
      '29.1',
    );
    await expect(
      tries.getByTestId('oddslab-tries-expected-hits'),
    ).toContainText('1.67');
    await expect(
      tries.getByTestId('oddslab-tries-expected-rolls'),
    ).toContainText('12');
    await expect(tries.getByTestId('oddslab-tries-for-50')).toContainText('10');
    await expect(tries.getByTestId('oddslab-tries-for-90')).toContainText('22');
    await expect(tries.getByTestId('oddslab-tries-for-99')).toContainText('37');
    await expect(tries.getByTestId('oddslab-tries-chart')).toBeVisible();
    await expectExplained(page, 'oddslab-tries');
  });

  test('links open each part, and a link while it is off offers the switch', async ({
    page,
  }) => {
    await page.goto('calculator/?tries=1d20&atLeast=20&n=10&k=2');
    await expect(page.getByTestId('until')).toBeVisible();
    await expect(page.getByTestId('until-attempts')).toHaveValue('10');
    await expect(page.getByTestId('oddslab-tries')).toHaveCount(0);
    await page
      .getByTestId('feature-note')
      .getByTestId('feature-enable')
      .click();
    const tries = page.getByTestId('oddslab-tries');
    await expect(tries.getByTestId('oddslab-tries-hits')).toHaveValue('2');
    // 1 − 0.95¹⁰ − 10 · 0.05 · 0.95⁹ = 8.6 %.
    await expect(tries.getByTestId('oddslab-tries-at-least')).toContainText(
      '8.6',
    );
    await expect(page.getByTestId('feature-note')).toHaveCount(0);

    await page.goto('calculator/?goal=d6&atLeast=20&chance=90&reach=3d6');
    await expect(page.getByTestId('reverse')).toBeVisible();
    await expect(page.getByTestId('reverse-target')).toHaveValue('90');
    await expect(
      page.getByTestId('oddslab-fewest').getByTestId('oddslab-fewest-needed'),
    ).toContainText('8d6');
    await expect(
      page
        .getByTestId('oddslab-reach')
        .getByTestId('oddslab-reach-total')
        .locator('[data-figure-value]'),
    ).toHaveText('7');

    await page.goto('calculator/?vs=3d6:2d10');
    await expect(page.getByTestId('calc-builder-1-input')).toHaveValue('2d10');
    await expect(page.getByTestId('oddslab-versus-win')).toContainText('42.4');
  });

  test('the palette reads "3d6 vs 2d10"', async ({ page }) => {
    await enableFeature(page, 'oddsLab');
    await page.goto('./');
    await page.getByTestId('palette-button').click();
    await page.getByTestId('palette-input').fill('3W6 gegen 2W10');
    const first = page.getByTestId('palette-option').first();
    await expect(first).toContainText('Head to head: 3d6 against 2d10');
    await expect(first).toContainText('42.4');
    await first.click();
    await expect(page).toHaveURL(/\/calculator\/$/);
    await expect(page.getByTestId('calc-builder-1-input')).toHaveValue('2d10');
    await expect(page.getByTestId('oddslab-versus-loss')).toContainText('50.0');
  });

  test('speaks German', async ({ page }) => {
    await enableFeature(page, 'oddsLab');
    await page.evaluate(() => localStorage.setItem('lang', 'de'));
    await page.goto('calculator/?vs=3d6:2d10');
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    const versus = page.getByTestId('oddslab-versus');
    await expect(versus).toContainText('Direktes Duell');
    await expect(versus).toContainText('Chancenlabor');
    await expect(versus.getByTestId('oddslab-versus-win')).toContainText(
      'Pool A gewinnt',
    );
    await expect(versus.getByTestId('oddslab-versus-win')).toContainText(
      '42,4',
    );
  });

  for (const theme of ['light', 'dark'] as const)
    test.describe(`${theme} theme`, () => {
      test.use({ colorScheme: theme, reducedMotion: 'reduce' });

      for (const [route, section] of [
        ['calculator/?vs=3d6:2d10', 'oddslab-versus'],
        ['calculator/?tries=1d6&exactly=6&n=10&k=2', 'oddslab-tries'],
        ['calculator/?goal=d6&atLeast=20&chance=90&reach=3d6', 'oddslab-reach'],
        ['calculator/?vs=3d6:2d10', 'oddslab-fingerprint'],
      ])
        test(`${section} has no WCAG violations`, async ({ page }) => {
          await enableFeature(page, 'oddsLab');
          await page.goto(route);
          await page.getByTestId(section).waitFor();
          await expectNoViolations(page);
        });
    });
});

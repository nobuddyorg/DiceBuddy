import { enableFeature, expect, FEATURES, test } from './fixture';

test.describe('feature switches', () => {
  test('a first visit shows the core only', async ({ page }) => {
    await page.goto('./');
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(nav.getByRole('link')).toHaveCount(3);
    await expect(page.getByTestId('nav-roll')).toBeVisible();
    await expect(page.getByTestId('nav-session')).toBeVisible();
    await expect(page.getByTestId('nav-calculator')).toBeVisible();
    await expect(page.getByTestId('nav-dice')).toHaveCount(0);
    await expect(page.getByTestId('nav-learn')).toHaveCount(0);

    await expect(page.getByTestId('favourites')).toHaveCount(0);
    await expect(page.getByTestId('hidden-switch')).toHaveCount(0);
    await expect(page.getByTestId('manual-switch')).toHaveCount(0);
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
    await expect(page.getByTestId('odds-exactly')).toBeVisible();
    await expect(page.getByTestId('table-mode-link')).toHaveCount(0);

    await page.getByTestId('nav-session').click();
    await expect(page.getByTestId('log-entry')).toHaveCount(1);
    await expect(page.getByTestId('players-panel')).toHaveCount(0);
    await expect(page.getByTestId('session-card')).toHaveCount(0);
    await expect(page.getByTestId('stats-link')).toHaveCount(0);
    await expect(page.getByTestId('share-link')).toHaveCount(0);
    await expect(page.getByTestId('pick-link')).toHaveCount(0);

    await page.goto('settings/');
    for (const feature of FEATURES)
      await expect(page.getByTestId(`feature-${feature}`)).not.toBeChecked();
    await expect(page.getByTestId('setting-fallacy')).not.toBeChecked();
    await expect(page.getByTestId('setting-stun')).toHaveCount(0);
  });

  test('switching extras on shows them where they belong', async ({ page }) => {
    await enableFeature(page, [
      'favourites',
      'hiddenRolls',
      'manualEntry',
      'tableMode',
      'players',
      'sessionCard',
      'stats',
      'share',
      'startPlayer',
      'diceWorkshop',
      'learn',
    ]);
    await expect(page.getByTestId('setting-stun')).toBeVisible();

    await page.goto('./');
    await expect(page.getByTestId('nav-dice')).toBeVisible();
    await expect(page.getByTestId('nav-learn')).toBeVisible();
    await expect(page.getByTestId('favourites')).toBeVisible();
    await expect(page.getByTestId('hidden-switch')).toBeVisible();
    await expect(page.getByTestId('manual-switch')).toBeVisible();
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('table-mode-link')).toBeVisible();

    await page.getByTestId('nav-session').click();
    await expect(page.getByTestId('players-panel')).toBeVisible();
    await expect(page.getByTestId('session-card')).toBeVisible();
    await expect(page.getByTestId('stats-link')).toBeVisible();
    await expect(page.getByTestId('share-link')).toBeVisible();
    await expect(page.getByTestId('pick-link')).toBeVisible();
  });

  for (const [route, feature, content] of [
    ['dice/', 'diceWorkshop', 'dice-tabs'],
    ['learn/', 'learn', 'learn-tabs'],
    ['stats/', 'stats', 'stats-all-time'],
    ['trophies/', 'trophies', 'trophy-moments'],
    ['table/', 'tableMode', 'table-mode'],
    ['pick/', 'startPlayer', 'pick-stage'],
    ['timer/', 'turnTimer', 'timer-page'],
    ['calculator/sheet/', 'cheatSheets', 'sheet'],
  ] as const) {
    test(`/${route} offers to switch ${feature} on, then shows it`, async ({
      page,
    }) => {
      await page.goto(route);
      await expect(page.getByTestId('feature-off')).toBeVisible();
      await expect(page.getByTestId(content)).toHaveCount(0);
      // The way back is there: the bottom bar shows, even on the table-mode and picker addresses.
      await expect(page.getByTestId('nav-roll')).toBeVisible();
      await page.getByTestId('feature-enable').click();
      await expect(page.getByTestId(content)).toBeVisible();
      await expect(page.getByTestId('feature-off')).toHaveCount(0);
      await page.reload();
      await expect(page.getByTestId(content)).toBeVisible();
      await page.goto('settings/');
      await expect(page.getByTestId(`feature-${feature}`)).toBeChecked();
    });
  }

  test('switching the dice workshop on adds its tab', async ({ page }) => {
    await page.goto('dice/');
    await page.getByTestId('feature-enable').click();
    await expect(page.getByTestId('nav-dice')).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByTestId('nav-learn')).toHaveCount(0);
  });

  test('a hidden roll can still be uncovered after hidden rolls are switched off', async ({
    page,
  }) => {
    await enableFeature(page, 'hiddenRolls');
    await page.goto('./');
    await page.getByTestId('hidden-switch').check();
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('hidden-result')).toBeVisible();

    await page.goto('settings/');
    await page.getByTestId('feature-hiddenRolls').uncheck();
    await page.getByTestId('nav-roll').click();
    await expect(page.getByTestId('hidden-switch')).toHaveCount(0);
    await page.getByTestId('hidden-result').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
    // The next roll is an open one.
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
    await expect(page.getByTestId('hidden-result')).toHaveCount(0);
  });

  test('with players switched off, rolls belong to no one', async ({
    page,
  }) => {
    await enableFeature(page, 'players');
    await page.goto('session/');
    await page.getByTestId('player-name').fill('Ana');
    await page.getByTestId('player-add').click();
    await page.getByTestId('nav-roll').click();
    await expect(page.getByTestId('player-turn')).toBeVisible();
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();

    await page.goto('settings/');
    await page.getByTestId('feature-players').uncheck();
    await page.getByTestId('nav-roll').click();
    await expect(page.getByTestId('player-turn')).toHaveCount(0);
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();

    await page.getByTestId('nav-session').click();
    const entries = page.getByTestId('log-entry');
    await expect(entries).toHaveCount(2);
    await expect(entries.filter({ hasText: '#1' })).toContainText('Ana');
    await expect(entries.filter({ hasText: '#2' })).not.toContainText('Ana');
  });

  test('the help page points to the switches', async ({ page }) => {
    await page.goto('help/');
    await page.getByTestId('help-features-link').click();
    await expect(page.getByTestId('feature-settings')).toBeVisible();
  });
});

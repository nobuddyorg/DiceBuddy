import {
  enableFeature,
  expect,
  FEATURES,
  storedRecords,
  test,
} from './fixture';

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

  test('removing the player whose turn it is passes the turn on', async ({
    page,
  }) => {
    await enableFeature(page, 'players');
    await page.goto('session/');
    for (const name of ['Ana', 'Bo', 'Cy']) {
      await page.getByTestId('player-name').fill(name);
      await page.getByTestId('player-add').click();
    }
    await page.getByTestId('pass-and-play').check();
    await page.getByRole('button', { name: 'Remove Ana' }).click();
    await page.getByTestId('nav-roll').click();
    const turn = page.getByTestId('player-turn');
    await expect(turn.getByRole('radio', { name: 'Bo' })).toBeChecked();
    // Pass-and-play goes on: after Bo's roll it is Cy's turn.
    await page.getByTestId('roll-button').click();
    await expect(turn.getByRole('radio', { name: 'Cy' })).toBeChecked();

    // The last in line leaves: the turn goes round to the first.
    await page.getByTestId('nav-session').click();
    await page.getByRole('button', { name: 'Remove Cy' }).click();
    await page.getByTestId('nav-roll').click();
    await expect(turn.getByRole('radio', { name: 'Bo' })).toBeChecked();
    await page.reload();
    await expect(turn.getByRole('radio', { name: 'Bo' })).toBeChecked();
  });

  test('rolls tapped faster than the page shows them each go to the next player', async ({
    page,
  }) => {
    await enableFeature(page, 'players');
    await page.goto('session/');
    for (const name of ['Ana', 'Bo', 'Cy']) {
      await page.getByTestId('player-name').fill(name);
      await page.getByTestId('player-add').click();
    }
    await page.getByTestId('pass-and-play').check();
    await page.getByTestId('nav-roll').click();
    // Three taps in one go, as a double tap or a held key gives: none waits for the page to show the one before.
    await page.getByTestId('roll-button').evaluate((button: HTMLElement) => {
      for (let tap = 0; tap < 4; tap++) button.click();
    });
    await expect(
      page.getByTestId('player-turn').getByRole('radio', { name: 'Bo' }),
    ).toBeChecked();
    await page.getByTestId('nav-session').click();
    const entries = page.getByTestId('log-entry');
    await expect(entries).toHaveCount(4);
    for (const [number, name] of [
      ['#1', 'Ana'],
      ['#2', 'Bo'],
      ['#3', 'Cy'],
      ['#4', 'Ana'],
    ])
      await expect(entries.filter({ hasText: number })).toContainText(name);
  });

  test('rolls tapped in one go on a first visit start one session, not one each', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('roll-button').evaluate((button: HTMLElement) => {
      for (let tap = 0; tap < 3; tap++) button.click();
    });
    await page.getByTestId('nav-session').click();
    await expect(page.getByTestId('log-entry')).toHaveCount(3);
    await expect
      .poll(async () => (await storedRecords(page, 'sessions')).length)
      .toBe(1);
    await expect
      .poll(async () => (await storedRecords(page, 'rolls')).length)
      .toBe(3);
  });

  test('a name half typed for one session is not given to the next one switched to', async ({
    page,
  }) => {
    await page.goto('session/');
    await page.getByTestId('session-new').click();
    await page.getByTestId('session-name').fill('Dragons');
    await page.getByTestId('session-rename').click();
    await page.getByTestId('session-new').click();
    await page.getByTestId('session-name').fill('Goblins');
    await page.getByTestId('session-rename').click();
    await page.getByTestId('session-name').fill('Half typed');
    await page.getByTestId('session-select').selectOption({ label: 'Dragons' });
    await expect(page.getByTestId('session-name')).toHaveValue('Dragons');
    await expect(page.getByTestId('session-rename')).toBeDisabled();
  });

  test('the help page points to the switches', async ({ page }) => {
    await page.goto('help/');
    await page.getByTestId('help-features-link').click();
    await expect(page.getByTestId('feature-settings')).toBeVisible();
  });

  test('an empty session says that a roll starts it, and leads to rolling', async ({
    page,
  }) => {
    await page.goto('session/');
    await expect(page.getByTestId('session-none')).toHaveText(
      'Your first roll starts a session by itself. Or start one here and name it first.',
    );
    await expect(page.getByTestId('roll-log-empty')).toContainText(
      'Every roll on the Roll page lands here.',
    );
    await page.getByTestId('roll-log-go').click();
    await page.getByTestId('roll-button').click();
    await page.getByTestId('nav-session').click();
    await expect(page.getByTestId('session-none')).toHaveCount(0);
    await expect(page.getByTestId('log-entry')).toHaveCount(1);
  });

  test('statistics and trophies come after the evaluation, for looking back', async ({
    page,
  }) => {
    await enableFeature(page, ['stats', 'trophies']);
    await page.goto('session/');
    await expect(page.getByTestId('session-table-tools')).toHaveCount(0);
    const order = await page
      .locator(
        '#evaluation-heading, [data-testid="stats-link"], [data-testid="trophies-link"]',
      )
      .evaluateAll((nodes) =>
        nodes.map((node) => node.id || node.getAttribute('data-testid')),
      );
    expect(order).toEqual([
      'evaluation-heading',
      'stats-link',
      'trophies-link',
    ]);
  });

  // A phone's settings run to several screens of skins, extras and sounds: an index at the top jumps to each part.
  test('the settings index jumps to each part, and lists the optional ones only when on', async ({
    page,
  }) => {
    await page.goto('settings/');
    const index = page.getByTestId('settings-index');
    await expect(index.getByRole('link')).toHaveText([
      'Appearance',
      'Features',
      'Feedback',
      'Hints',
      'Your data',
    ]);
    await index.getByRole('link', { name: 'Your data' }).click();
    await expect(page).toHaveURL(/#data$/);
    await expect(page.getByTestId('data-management')).toBeInViewport();
    await index.getByRole('link', { name: 'Features' }).click();
    await expect(page.getByTestId('feature-settings')).toBeInViewport();
    await page.getByTestId('feature-share').check();
    await page.getByTestId('feature-streamOverlay').check();
    await expect(index.getByRole('link')).toHaveText([
      'Appearance',
      'Features',
      'Feedback',
      'Stream overlay',
      'Hints',
      'Shared sessions',
      'Your data',
    ]);
    await index.getByRole('link', { name: 'Shared sessions' }).click();
    await expect(page.getByTestId('setting-stun')).toBeInViewport();
  });
});

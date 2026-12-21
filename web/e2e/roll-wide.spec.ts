import { enableFeature, expect, test } from './fixture';

// Roll and Session on a big screen: the dice land in a tray, picked and rolled from a dock at its foot, with the
// session beside it; Session is a dashboard. A phone keeps its column, which the other specs cover on both projects.
test.describe('roll on a big screen', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(isMobile, 'the wide layout is for big screens');
  });

  test('the dock picks the dice and rolls them into the tray', async ({
    page,
  }) => {
    await page.goto('');
    const tray = page.getByTestId('roll-tray');
    await expect(tray.getByTestId('roll-empty')).toBeVisible();
    const dock = tray.getByTestId('pool-card');
    await dock.getByTestId('pool-builder-clear').click();
    await dock.getByTestId('pool-builder-add-d6').click();
    await dock.getByTestId('pool-builder-add-d6').click();
    await dock.getByTestId('pool-builder-add-d20').click();
    await expect(dock.getByTestId('pool-builder-input')).toHaveValue(
      '2d6+1d20',
    );
    await expect(dock.getByTestId('pool-builder-remove-d6')).toHaveText('2');
    // The button says Roll; what it will roll and its key stand on it as its description.
    const roll = dock.getByTestId('roll-button');
    await expect(roll).toHaveText('Roll');
    await expect(roll).toHaveAccessibleDescription('2d6+1d20 Space');
    await roll.click();
    await expect(tray.getByTestId('roll-total')).toBeVisible();
    await expect(tray.getByTestId('roll-odds')).toBeVisible();
    // The badge takes one away.
    await dock.getByTestId('pool-builder-remove-d6').click();
    await expect(dock.getByTestId('pool-builder-input')).toHaveValue(
      '1d6+1d20',
    );
  });

  test('the title spans the page, and the session starts level with the tray', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('');
    const title = await page.getByRole('heading', { level: 1 }).boundingBox();
    const tray = await page.getByTestId('roll-tray').boundingBox();
    const side = await page
      .getByRole('complementary', { name: 'This session' })
      .boundingBox();
    expect(side!.x).toBeGreaterThan(tray!.x + tray!.width);
    expect(side!.y).toBeGreaterThan(title!.y + title!.height);
    expect(Math.abs(side!.y - tray!.y)).toBeLessThan(1);
  });

  test('the dock is two rows: the notation with its actions, and one button per die', async ({
    page,
  }) => {
    // The narrowest screen with the session beside the tray.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('');
    const dock = page.getByTestId('pool-card');
    const top = async (testId: string) =>
      (await dock.getByTestId(testId).boundingBox())!.y;
    const input = await dock.getByTestId('pool-builder-input').boundingBox();
    for (const action of ['copy-link', 'pool-builder-custom'])
      expect(await top(action)).toBeLessThan(input!.y + input!.height);
    const d4 = await top('pool-builder-add-d4');
    for (const sides of [6, 8, 10, 12, 20, 100])
      expect(await top(`pool-builder-add-d${sides}`)).toBe(d4);
    // The link and the clearing button keep their words as their names.
    await expect(dock.getByTestId('copy-link')).toHaveAccessibleName(
      'Copy link',
    );
    await dock.getByRole('button', { name: 'Clear' }).click();
    await expect(dock.getByTestId('pool-builder-input')).toHaveValue('');
    await expect(dock.getByTestId('pool-builder-clear')).toBeHidden();
  });

  test('typed notation that is not dice yet says why and cannot be rolled', async ({
    page,
  }) => {
    await page.goto('');
    const input = page.getByTestId('pool-builder-input');
    await input.fill('2d');
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByTestId('pool-builder-message')).toHaveAttribute(
      'role',
      'alert',
    );
    await expect(page.getByTestId('roll-button')).toBeDisabled();
    await input.fill('2d6+3');
    await expect(page.getByTestId('pool-builder-modifier')).toContainText('+3');
    // Out of the field, Space rolls.
    await page.getByTestId('roll-tray').click({ position: { x: 40, y: 40 } });
    await page.keyboard.press('Space');
    await expect(page.getByTestId('roll-total')).toBeVisible();
  });

  test('the session runs beside the tray, newest roll first', async ({
    page,
  }) => {
    await page.goto('');
    await page.getByTestId('pool-builder-input').fill('1d20');
    await page.getByTestId('roll-button').click();
    await page.getByTestId('roll-button').click();
    const session = page.getByTestId('roll-session');
    await expect(session.getByTestId('log-entry')).toHaveCount(2);
    await expect(session).toContainText('#2');
    await expect(session.getByTestId('roll-session-luck')).not.toHaveText('–');
    await session.getByTestId('roll-session-link').click();
    await expect(page).toHaveURL(/\/session\/$/);
  });

  test('the switches, whose turn it is and the favourites sit beside the tray', async ({
    page,
  }) => {
    await enableFeature(page, [
      'hiddenRolls',
      'manualEntry',
      'favourites',
      'players',
    ]);
    await page.goto('session/');
    await page.getByTestId('player-name').fill('Ana');
    await page.getByTestId('player-add').click();
    await page.goto('');
    await expect(page.getByTestId('player-turn')).toContainText('Ana');
    await page.getByTestId('pool-builder-input').fill('2d6');
    await page.getByTestId('favourite-name').fill('Attack');
    await page.getByTestId('favourite-save').click();
    await expect(page.getByTestId('favourite')).toContainText('Attack');

    await page.getByTestId('hidden-switch').click();
    await page.getByTestId('roll-button').click();
    await page.getByTestId('hidden-result').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();

    // Real dice: the Roll button gives way to the form under the dock.
    await page.getByTestId('manual-switch').click();
    await expect(page.getByTestId('roll-button')).toHaveCount(0);
    await expect(page.getByTestId('roll-tray')).toContainText(
      'Enter real dice',
    );
  });
});

test.describe('session on a big screen', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(isMobile, 'the wide layout is for big screens');
  });

  test('a dashboard: the session at a glance, the charts side by side, the log across the page', async ({
    page,
  }) => {
    await page.goto('');
    await page.getByTestId('pool-builder-input').fill('3d6');
    for (let i = 0; i < 3; i++) await page.getByTestId('roll-button').click();
    await page.goto('session/');
    // The session's name heads the page; the rolls are counted under it.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      /^Session /,
    );
    await expect(page.getByTestId('session-summary')).toContainText('3');
    await expect(page.getByTestId('luck-meter')).toBeVisible();
    await expect(page.getByTestId('session-rarest')).toContainText('3d6');
    const histogram = await page.getByTestId('histogram').boundingBox();
    const curve = await page.getByTestId('luck-curve').boundingBox();
    expect(histogram && curve && curve.x > histogram.x + histogram.width).toBe(
      true,
    );
    // The log runs across the page under the charts, the session's own settings after it.
    const log = await page.getByTestId('roll-log').boundingBox();
    const picker = await page.getByTestId('session-card-picker').boundingBox();
    expect(log && histogram && log.y > histogram.y + histogram.height).toBe(
      true,
    );
    expect(log && picker && picker.y > log.y).toBe(true);
    await expect(page.getByTestId('log-entry')).toHaveCount(3);
  });
});

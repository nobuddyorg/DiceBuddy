import type { Page } from '@playwright/test';

import {
  enableFeature,
  expect,
  hasWebGL,
  settingsStored,
  test,
} from './fixture';

// The rest of the suite rolls under reduced motion (playwright.config.ts); here the dice fly.
test.use({ reducedMotion: 'no-preference' });

/** The faces of the roll as the live region announced them: "Rolled 3, 5. Total 8, chance …". */
async function announcedFaces(page: Page): Promise<string[]> {
  const text = await page.getByTestId('roll-announcement').textContent();
  const faces = /Rolled ([^.]*)\./.exec(text ?? '')?.[1] ?? '';
  return faces.split(',').map((face) => face.trim());
}

/**
 * The first frame compiles the shaders, which a software GPU on a busy CI runner can take a while over; the page answers
 * no question until it is done, not even whether the dice are there.
 */
const CANVAS = { timeout: 15_000 };

/**
 * Takes over the page's clock, so that freeze() can later hold it still, timers and animation frames included: a throw
 * then waits mid-air for the test to look at it instead of racing it.
 */
async function holdTime(page: Page) {
  await page.clock.install({ time: new Date('2026-06-01T12:00:00') });
}

/**
 * Stops the page's time a moment from now (time runs on while the test asks), without jumping far ahead and firing
 * every timer that was waiting, such as a chunk still loading.
 */
async function freeze(page: Page) {
  // A busy page (shaders compiling) can let that moment pass before the pause arrives: then ask again.
  await expect(async () => {
    const now = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(now + 1_000);
  }).toPass();
}

test.describe('3D dice', () => {
  // Every test here compiles shaders and draws with a software GPU on CI, which takes its time on a busy runner.
  test.beforeEach(() => test.slow());

  test('throw the decided roll, land showing it, and a tap skips to the numbers', async ({
    page,
  }) => {
    await holdTime(page);
    await page.goto('./');
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    await page.getByTestId('pool-builder-input').fill('2d6');
    await freeze(page);
    const roll = page.getByTestId('roll-button');
    await roll.click();

    const dice = page.getByTestId('dice-3d');
    await expect(dice).toBeVisible(CANVAS);
    await expect(dice.locator('canvas')).toHaveCount(1, CANVAS);
    await expect(dice).toHaveAttribute('aria-hidden', 'true');
    // The numbers wait under the dice, but the live region has already spoken.
    await expect(page.getByTestId('roll-total')).not.toBeVisible();
    await expect(page.getByTestId('roll-announcement')).not.toBeEmpty();

    // Fairness: the dice land on exactly the faces the roll decided.
    const showing = (await dice.getAttribute('data-showing'))!.split(' ');
    expect(showing).toEqual(await announcedFaces(page));

    await page.mouse.click(10, 300);
    await expect(dice).toHaveCount(0);
    await expect(page.getByTestId('roll-total')).toBeVisible();
    // Skipping never moved focus: it stays on the Roll button.
    await expect(roll).toBeFocused();
  });

  test('the new total never shows before the dice are thrown: not while the roll is being saved', async ({
    page,
  }) => {
    await page.goto('./');
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    await page.getByTestId('pool-builder-input').fill('2d6');
    // Watch every change to the page from the press on: the total must not be visible until the dice are there.
    await page.evaluate(() => {
      const state = window as unknown as { __leaked?: boolean };
      state.__leaked = false;
      const check = () => {
        if (document.querySelector('[data-testid="dice-3d"]')) {
          watcher.disconnect();
          return;
        }
        const total = document.querySelector<HTMLElement>(
          '[data-testid="roll-total"]',
        );
        if (total?.checkVisibility({ visibilityProperty: true }))
          state.__leaked = true;
      };
      const watcher = new MutationObserver(check);
      watcher.observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
      });
    });
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('dice-3d')).toBeVisible(CANVAS);
    expect(
      await page.evaluate(
        () => (window as unknown as { __leaked?: boolean }).__leaked,
      ),
    ).toBe(false);
  });

  test('a key skips too, and left alone the throw ends by itself within moments', async ({
    page,
  }) => {
    await holdTime(page);
    await page.goto('./');
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    await freeze(page);
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('dice-3d').locator('canvas')).toHaveCount(
      1,
      CANVAS,
    );
    // Space on the still focused Roll button (also the roll shortcut) only skips: it does not roll again.
    await expect(page.getByTestId('roll-button')).toBeFocused();
    const announced = await page.getByTestId('roll-announcement').textContent();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('dice-3d')).toHaveCount(0);
    await expect(page.getByTestId('roll-total')).toBeVisible();
    // With the clock held, a second throw would still be on screen.
    await page.waitForTimeout(500);
    await expect(page.getByTestId('dice-3d')).toHaveCount(0);
    await expect(page.getByTestId('roll-announcement')).toHaveText(announced!);

    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('dice-3d').locator('canvas')).toHaveCount(
      1,
      CANVAS,
    );
    await page.clock.resume();
    await expect(page.getByTestId('dice-3d')).toHaveCount(0, {
      timeout: 15_000,
    });
    await expect(page.getByTestId('roll-total')).toBeVisible();
  });

  test('with "keep the dice until I tap" they wait at rest until the tap, the numbers under them once they land', async ({
    page,
  }) => {
    await page.goto('settings/');
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    await page.getByTestId('setting-dice-until-tap').click();
    await settingsStored(page, (settings) => settings.diceUntilTap === true);
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    const dice = page.getByTestId('dice-3d');
    await expect(dice.locator('canvas')).toHaveCount(1, CANVAS);
    await expect(dice).toContainText(/continue/);
    // At rest, the throw does not end by itself: long past the whole animation (1.7 s) the dice are still there.
    await expect(dice).toHaveAttribute('data-state', 'resting', CANVAS);
    await page.waitForTimeout(3_000);
    await expect(dice).toHaveAttribute('data-state', 'resting');
    // Landed, the dice no longer hide the result: it is in place under them, behind the glass, before the tap.
    await expect(page.getByTestId('roll-total')).toBeVisible();
    await expect(dice).toHaveAttribute('data-landed', 'true');
    // The page under the dice stays put: the wheel does not scroll it.
    const scrolled = () => page.evaluate(() => window.scrollY);
    const before = await scrolled();
    await page.mouse.move(200, 300);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(300);
    expect(await scrolled()).toBe(before);
    // Roll again straight from the resting dice: one tap clears them and throws the next roll.
    await page.getByTestId('dice-3d-again').click();
    await expect(dice).toHaveAttribute('data-state', 'resting', CANVAS);
    await dice.click();
    await expect(dice).toHaveCount(0);
    await expect(page.getByTestId('roll-total')).toBeVisible();
    await page.getByTestId('nav-session').click();
    await expect(page.getByTestId('log-entry')).toHaveCount(2);
  });

  test('the numbers show as soon as the dice land, while the dice still stand over them', async ({
    page,
  }) => {
    await page.goto('./');
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    await page.getByTestId('pool-builder-input').fill('2d6');
    // Notes, every frame, whether the total was seen while the dice were still there and not yet giving way.
    await page.evaluate(() => {
      const marks = window as unknown as { seenUnderDice?: boolean };
      marks.seenUnderDice = false;
      const look = () => {
        const total = document.querySelector<HTMLElement>(
          '[data-testid="roll-total"]',
        );
        if (
          document.querySelector(
            '[data-testid="dice-3d"]:not([data-state="fading"])',
          ) &&
          total?.checkVisibility({ visibilityProperty: true })
        )
          marks.seenUnderDice = true;
        if (!marks.seenUnderDice) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.getByTestId('roll-button').click();
    const dice = page.getByTestId('dice-3d');
    await expect(dice.locator('canvas')).toHaveCount(1, CANVAS);
    await expect(dice).toHaveCount(0, CANVAS);
    expect(
      await page.evaluate(
        () => (window as unknown as { seenUnderDice?: boolean }).seenUnderDice,
      ),
    ).toBe(true);
  });

  test('table mode throws 3D dice once switched on there, and not before', async ({
    page,
  }) => {
    await enableFeature(page, 'tableMode');
    await page.goto('table/');
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    const toggle = page.getByTestId('table-dice3d');
    await expect(toggle).not.toBeChecked();
    // The table shows the result twice, the far side's copy upside down: the near one is the last.
    const total = page.getByTestId('table-total').last();
    await page.getByTestId('table-roll').click();
    await expect(total).toBeVisible();
    await expect(page.getByTestId('dice-3d')).toHaveCount(0);

    await toggle.click();
    await expect(toggle).toBeChecked();
    await page.getByTestId('table-roll').click();
    await expect(page.getByTestId('dice-3d').locator('canvas')).toHaveCount(
      1,
      CANVAS,
    );
    // What the dice land showing is the roll the table then shows, once they give way. Not a tap to hurry them: a
    // throw can end by itself before the tap lands, and the tap would then wait for dice that are gone.
    const showing = await page
      .getByTestId('dice-3d')
      .getAttribute('data-showing');
    await expect(page.getByTestId('dice-3d')).toHaveCount(0, CANVAS);
    await expect(total).toBeVisible();
    const sum = showing!
      .split(' ')
      .map(Number)
      .reduce((a, b) => a + b, 0);
    await expect(total).toHaveText(new Intl.NumberFormat('en').format(sum));
  });

  test('a hidden roll tumbles with blank question marks: no value reaches the dice', async ({
    page,
  }) => {
    await enableFeature(page, 'hiddenRolls');
    await holdTime(page);
    await page.goto('./');
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    await page.getByTestId('pool-builder-input').fill('1d20+1d100');
    await page.getByTestId('hidden-switch').check();
    await freeze(page);
    await page.getByTestId('roll-button').click();
    const dice = page.getByTestId('dice-3d');
    await expect(dice).toBeVisible(CANVAS);
    await expect(dice).toHaveAttribute('data-showing', '? ? ?');
    await expect(dice.locator('canvas')).toHaveCount(1, CANVAS);
    await page.mouse.click(10, 300);
    await expect(page.getByTestId('hidden-result')).toBeVisible();
    await expect(page.getByTestId('roll-total')).toHaveCount(0);
  });

  test('a big pool throws a handful of each kind and counts the rest', async ({
    page,
  }) => {
    await holdTime(page);
    await page.goto('./');
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    await page.getByTestId('pool-builder-input').fill('5d6+22d100+20d20');
    await freeze(page);
    await page.getByTestId('roll-button').click();
    const dice = page.getByTestId('dice-3d');
    await expect(dice).toBeVisible(CANVAS);
    const showing = (await dice.getAttribute('data-showing'))!.split(' ');
    expect(showing.length).toBeLessThanOrEqual(12);
    await expect(dice).toContainText('more');
    await expect(dice.locator('canvas')).toHaveCount(1, CANVAS);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('roll-total')).toBeVisible();
  });

  test('stay smooth enough on a slow phone CPU: the throw ends on time, no long freeze', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'CPU throttling needs CDP.');
    await page.goto('./');
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    await page.getByTestId('pool-builder-input').fill('3d6+2d20+1d100');
    // Let the idle warm-up fetch three.js and compile the shaders first, as it would while a person builds a pool.
    await page.waitForTimeout(5_000);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    // The page keeps its own record: a throttled main thread answers the test's polls too late to see the dice fly.
    await page.evaluate(() => {
      const record = { frames: [] as number[], shown: -1, gone: -1 };
      (window as unknown as { throw3d: typeof record }).throw3d = record;
      const loop = (time: number) => {
        const flying =
          document.querySelector('[data-testid="dice-3d"]') !== null;
        if (flying) {
          if (record.shown < 0) record.shown = time;
          record.frames.push(time);
        } else if (record.shown >= 0) {
          record.gone = time;
          return;
        }
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
    await page.getByTestId('roll-button').click();
    await page.waitForFunction(
      () =>
        (window as unknown as { throw3d: { gone: number } }).throw3d.gone >= 0,
      undefined,
      { timeout: 25_000 },
    );
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    const { frames, shown, gone } = await page.evaluate(
      () =>
        (
          window as unknown as {
            throw3d: { frames: number[]; shown: number; gone: number };
          }
        ).throw3d,
    );
    const elapsed = gone - shown;
    const gaps = frames.slice(1).map((time, i) => time - frames[i]);
    const sorted = [...gaps].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
    test.info().annotations.push({
      type: 'performance',
      description: `4x CPU: ${frames.length} frames, median ${median.toFixed(1)} ms, longest ${Math.max(0, ...gaps).toFixed(0)} ms, throw ${elapsed.toFixed(0)} ms`,
    });
    console.log(test.info().annotations.at(-1)!.description);
    await expect(page.getByTestId('roll-total')).toBeVisible();
    // Generous: CI draws with a software GPU. What matters is that a slow device never holds the numbers back for long.
    expect(elapsed).toBeLessThan(15_000);
  });

  test("a world skin's table can be left out: its dice then land on the bare background", async ({
    page,
  }) => {
    await page.goto('settings/');
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    await page.getByTestId('skin-western').click();
    await expect(page.locator('html')).toHaveAttribute('data-skin', 'western');
    const table = page.getByTestId('setting-skin-table');
    await expect(table).toBeChecked();
    await table.uncheck();
    await settingsStored(page, (settings) => settings.skinTable === false);
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    const dice = page.getByTestId('dice-3d');
    await expect(dice.locator('canvas')).toHaveCount(1, CANVAS);
    await expect(dice).toHaveAttribute('data-table', 'none');
  });

  test('the ocean world throws its pearl dice onto wet sand', async ({
    page,
  }) => {
    await page.goto('settings/');
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    await page.getByTestId('skin-ocean').click();
    await expect(page.locator('html')).toHaveAttribute('data-skin', 'ocean');
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    const dice = page.getByTestId('dice-3d');
    await expect(dice.locator('canvas')).toHaveCount(1, CANVAS);
    await expect(dice).toHaveAttribute('data-table', 'sand');
  });

  test('the desert throws its own dice onto a slab of sandstone', async ({
    page,
  }) => {
    await page.goto('settings/');
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    await page.getByTestId('skin-desert').click();
    await expect(page.locator('html')).toHaveAttribute('data-skin', 'desert');
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('appearance') ?? ''))
      .toContain('"skin":"desert"');
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    const dice = page.getByTestId('dice-3d');
    await expect(dice.locator('canvas')).toHaveCount(1, CANVAS);
    await expect(dice).toHaveAttribute('data-table', 'sandstone');
  });

  test('the cyberpunk dice land on a circuit board that comes in a chunk of its own', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('settings/');
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    await page.getByTestId('skin-cyberpunk').click();
    await expect(page.locator('html')).toHaveAttribute(
      'data-skin',
      'cyberpunk',
    );
    // The dice stay until tapped, so the test can look at them at rest.
    await page.getByTestId('setting-dice-until-tap').click();
    await settingsStored(page, (settings) => settings.diceUntilTap === true);
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    const dice = page.getByTestId('dice-3d');
    await expect(dice.locator('canvas')).toHaveCount(1, CANVAS);
    await expect(dice).toHaveAttribute('data-table', 'circuit');
    await expect(dice).toHaveAttribute('data-state', 'resting', CANVAS);
    await dice.click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('the arcane dice land on their star cloth', async ({ page }) => {
    await page.goto('settings/');
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    await page.getByTestId('skin-arcane').click();
    await expect(page.locator('html')).toHaveAttribute('data-skin', 'arcane');
    await settingsStored(
      page,
      (settings) =>
        (settings.appearance as { skin?: string } | undefined)?.skin ===
        'arcane',
    );
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    const dice = page.getByTestId('dice-3d');
    await expect(dice.locator('canvas')).toHaveCount(1, CANVAS);
    await expect(dice).toHaveAttribute('data-table', 'starcloth');
  });

  test('table mode steps aside while the dice are out: the skin shows behind the veil, the controls come back after', async ({
    page,
  }) => {
    await enableFeature(page, 'tableMode');
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    await page.getByTestId('skin-dragon').click();
    await page.getByTestId('setting-dice-until-tap').click();
    await settingsStored(page, (settings) => settings.diceUntilTap === true);
    await page.goto('table/');
    const tableMode = page.getByTestId('table-mode');
    const opaque = await tableMode.evaluate(
      (node) => getComputedStyle(node).backgroundColor,
    );
    expect(opaque).not.toBe('rgba(0, 0, 0, 0)');
    await page.getByTestId('table-dice3d').click();
    const roll = page.getByTestId('table-roll');
    await roll.click();
    const dice = page.getByTestId('dice-3d');
    await expect(dice).toHaveAttribute('data-state', 'resting', CANVAS);

    await expect(tableMode).toHaveAttribute('data-backdrop', 'true');
    await expect(tableMode).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    // The controls fade out of sight, and the veil stays between the skin's backdrop and the dice.
    await expect(roll.locator('..')).toHaveCSS('opacity', '0');
    await expect(dice).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

    await dice.click();
    await expect(dice).toHaveCount(0);
    await expect(tableMode).not.toHaveAttribute('data-backdrop');
    await expect(tableMode).toHaveCSS('background-color', opaque);
    await expect(roll.locator('..')).toHaveCSS('opacity', '1');
    await expect(page.getByTestId('table-total').last()).toBeVisible();
  });

  test('can be switched off in Settings, and the skin choice is kept', async ({
    page,
  }) => {
    await page.goto('settings/');
    const toggle = page.getByTestId('setting-dice3d');
    await expect(toggle).toBeChecked();
    if (await hasWebGL(page)) {
      await page
        .getByTestId('setting-dice-skin')
        .getByText('Glass', { exact: true })
        .click();
      await page
        .getByTestId('setting-dice-table')
        .getByText('Slate', { exact: true })
        .click();
      await settingsStored(
        page,
        (settings) =>
          settings.diceSkin === 'glass' && settings.diceTable === 'slate',
      );
      await expect(
        page.getByTestId('dice-preview').locator('canvas'),
      ).toHaveCount(1);
      await page.reload();
      await expect(
        page.locator('input[name="dice-skin"][value="glass"]'),
      ).toBeChecked();
      await expect(
        page.getByTestId('setting-dice-table').locator('input[value="slate"]'),
      ).toBeChecked();
    }
    await toggle.uncheck();
    await expect(page.getByTestId('dice3d-options')).toHaveCount(0);
    await settingsStored(page, (settings) => settings.dice3d === false);
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
    await expect(page.getByTestId('dice-3d')).toHaveCount(0);
  });
});

test('Reduce animations under Appearance keeps the dice still too', async ({
  page,
}) => {
  await page.goto('settings/');
  await page.getByTestId('setting-reduce-motion').check();
  await expect(page.getByTestId('setting-dice3d')).toHaveAccessibleDescription(
    'Off while animations are reduced, here under Appearance or by your system.',
  );
  await expect(page.getByTestId('dice3d-options')).toHaveCount(0);
  await settingsStored(
    page,
    (settings) =>
      (settings.appearance as { reduceMotion?: boolean } | undefined)
        ?.reduceMotion === true,
  );
  await page.goto('./');
  await page.getByTestId('roll-button').click();
  await expect(page.getByTestId('roll-total')).toBeVisible();
  await expect(page.getByTestId('dice-3d')).toHaveCount(0);
});

test.describe('3D dice under reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('never fly: the numbers show at once', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
    await expect(page.getByTestId('dice-3d')).toHaveCount(0);
  });

  test('Settings say why, and offer no skins or preview to load', async ({
    page,
  }) => {
    await page.goto('settings/');
    await expect(page.getByTestId('setting-dice3d')).toBeChecked();
    await expect(
      page.getByTestId('setting-dice3d'),
    ).toHaveAccessibleDescription(
      'Off while animations are reduced, here under Appearance or by your system.',
    );
    await expect(page.getByTestId('dice3d-options')).toHaveCount(0);
  });
});

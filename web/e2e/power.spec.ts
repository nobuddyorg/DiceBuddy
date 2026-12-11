import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { enableFeature, expect, test } from './fixture';

const palette = (page: Page) => page.getByTestId('command-palette');
const paletteInput = (page: Page) => page.getByTestId('palette-input');
const options = (page: Page) => page.getByTestId('palette-option');

async function openPaletteWithKeys(page: Page) {
  await page.keyboard.press('Control+k');
  await expect(paletteInput(page)).toBeFocused();
}

/** The rolls in the current session, as the session log counts them. */
async function logCount(page: Page): Promise<number> {
  await page.getByTestId('nav-session').click();
  await expect(page.getByTestId('session-picker')).toBeVisible();
  return page.getByTestId('log-entry').count();
}

test.describe('command palette', () => {
  test('opens with Ctrl+K and with the header button, and Escape closes it', async ({
    page,
  }) => {
    await page.goto('./');
    await openPaletteWithKeys(page);
    await expect(palette(page)).toBeVisible();
    await expect(paletteInput(page)).toHaveAttribute('role', 'combobox');
    await page.keyboard.press('Escape');
    await expect(palette(page)).toBeHidden();

    await page.getByTestId('palette-button').click();
    await expect(paletteInput(page)).toBeFocused();
    // Ctrl+K toggles it shut again, even from inside its field.
    await page.keyboard.press('Control+k');
    await expect(palette(page)).toBeHidden();
  });

  test('rolls typed notation on the Roll page, with an Undo', async ({
    page,
  }) => {
    await page.goto('calculator/');
    await openPaletteWithKeys(page);
    await paletteInput(page).fill('3d6+1d8');
    await expect(options(page).first()).toContainText('Roll 3d6+1d8');
    await expect(paletteInput(page)).toHaveAttribute(
      'aria-activedescendant',
      (await options(page).first().getAttribute('id')) as string,
    );
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/DiceBuddy\/$/);
    await expect(page.getByTestId('pool-builder-input')).toHaveValue('3d6+1d8');
    const total = Number(await page.getByTestId('roll-total').textContent());
    expect(total).toBeGreaterThanOrEqual(4);
    expect(total).toBeLessThanOrEqual(26);
    await expect(page.getByTestId('toast')).toContainText(String(total));

    // The toast's Undo takes the roll back out.
    await page.getByTestId('toast-undo').click();
    await expect(page.getByTestId('roll-empty')).toBeVisible();
  });

  test('moves through options with the arrow keys and navigates', async ({
    page,
  }) => {
    await page.goto('./');
    await openPaletteWithKeys(page);
    await paletteInput(page).fill('calculator');
    const first = options(page).first();
    await expect(first).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowDown');
    await expect(first).toHaveAttribute('aria-selected', 'false');
    await page.keyboard.press('ArrowUp');
    await expect(first).toHaveAttribute('aria-selected', 'true');
    await expect(first).toContainText('Calculator');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/calculator\/$/);
    await expect(page.getByTestId('chances')).toBeVisible();
  });

  test('answers a chance question and opens it in the calculator', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('palette-button').click();
    await paletteInput(page).fill('3d6 >= 15');
    // 20 of the 216 outcomes of 3d6 sum to 15 or more.
    await expect(options(page).first()).toContainText('9.3');
    await options(page).first().click();
    await expect(page).toHaveURL(/\/calculator\/$/);
    await expect(page.getByTestId('calc-builder-0-input')).toHaveValue('3d6');
    await expect(page.getByTestId('sum-value')).toHaveValue('15');
    await expect(page.getByTestId('calc-probability-0')).toContainText('9.3');
  });

  test('finds pages in the other language, and says when nothing matches', async ({
    page,
  }) => {
    await page.goto('./');
    await openPaletteWithKeys(page);
    await paletteInput(page).fill('Einstellungen');
    await expect(options(page).first()).toContainText('Settings');
    await paletteInput(page).fill('qqqqzzzz');
    await expect(page.getByTestId('palette-empty')).toBeVisible();
    await expect(paletteInput(page)).toHaveAttribute('aria-expanded', 'false');
  });

  test('switches sessions and toggles settings', async ({ page }) => {
    await page.goto('session/');
    await page.getByTestId('session-new').click();
    await page.getByTestId('session-name').fill('Dragons');
    await page.getByTestId('session-rename').click();
    await page.getByTestId('session-new').click();
    await openPaletteWithKeys(page);
    await paletteInput(page).fill('switch dragons');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('session-name')).toHaveValue('Dragons');

    await openPaletteWithKeys(page);
    await paletteInput(page).fill('theme dark');
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });
});

test.describe('keyboard shortcuts', () => {
  test('roll, open the sheet, switch areas, remove and restore a roll', async ({
    page,
  }) => {
    await page.goto('./');
    await expect(page.getByTestId('roll-empty')).toBeVisible();
    await page.keyboard.press(' ');
    await expect(page.getByTestId('roll-total')).toBeVisible();
    await page.keyboard.press('r');

    await page.keyboard.press('?');
    await expect(page.getByTestId('shortcut-sheet')).toBeVisible();
    // With a dialog open the keys are the dialog's.
    await page.keyboard.press('3');
    await expect(page).toHaveURL(/\/DiceBuddy\/$/);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('shortcut-sheet')).toBeHidden();

    await page.keyboard.press('3');
    await expect(page).toHaveURL(/\/calculator\/$/);
    await page.keyboard.press('2');
    await expect(page).toHaveURL(/\/session\/$/);
    await expect(page.getByTestId('log-entry')).toHaveCount(2);

    await page.keyboard.press('z');
    await expect(page.getByTestId('log-entry')).toHaveCount(1);
    await expect(page.getByTestId('toast')).toContainText('Roll removed');
    await page.keyboard.press('Control+z');
    await expect(page.getByTestId('log-entry')).toHaveCount(2);
  });

  test('do not fire while typing in a field', async ({ page }) => {
    await page.goto('./');
    const field = page.getByTestId('pool-builder-input');
    await field.fill('');
    await field.pressSequentially('2d6 + 1d4');
    await expect(field).toHaveValue('2d6 + 1d4');
    await page.keyboard.press('n');
    await page.keyboard.press('2');
    await page.keyboard.press('?');
    await expect(page).toHaveURL(/\/DiceBuddy\/$/);
    await expect(page.getByTestId('shortcut-sheet')).toBeHidden();
    await expect(page.getByTestId('roll-empty')).toBeVisible();
    await expect(field).toHaveValue('2d6 + 1d4n2?');
  });

  test('/ jumps to the dice field, from any page', async ({ page }) => {
    await page.goto('help/');
    await page.keyboard.press('/');
    await expect(page).toHaveURL(/\/DiceBuddy\/$/);
    await expect(page.getByTestId('pool-builder-input')).toBeFocused();
  });

  test('H flips a hidden roll when the extra is on', async ({ page }) => {
    await enableFeature(page, 'hiddenRolls');
    await page.goto('./');
    await page.keyboard.press('h');
    await expect(page.getByTestId('hidden-switch')).toBeChecked();
    await page.keyboard.press('h');
    await expect(page.getByTestId('hidden-switch')).not.toBeChecked();
  });

  test('T opens table mode, where Space rolls', async ({ page }) => {
    await enableFeature(page, 'tableMode');
    await page.goto('./');
    await page.keyboard.press('t');
    await expect(page.getByTestId('table-mode')).toBeVisible();
    await page.keyboard.press(' ');
    await expect(page.getByTestId('table-total').last()).toBeVisible();
  });

  test('N starts a session, which Undo takes back', async ({ page }) => {
    await page.goto('session/');
    await page.getByTestId('session-name').waitFor({ state: 'detached' });
    await page.keyboard.press('n');
    await expect(page.getByTestId('session-name')).toBeVisible();
    await expect(page.getByTestId('toast')).toContainText('New session');
    await page.getByTestId('toast-undo').click();
    await expect(page.getByTestId('session-name')).toHaveCount(0);
  });

  test('are listed in Help', async ({ page }) => {
    await page.goto('help/');
    await expect(page.getByTestId('help-shortcuts')).toContainText('Ctrl');
    await page.getByTestId('language-toggle').click();
    await expect(page.getByTestId('help-shortcuts')).toContainText(
      'Tastenkürzel',
    );
    await expect(page.getByTestId('help-shortcuts')).toContainText('Strg');
  });
});

test.describe('undo', () => {
  test('restores a deleted roll', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    await page.getByTestId('roll-button').click();
    await page.getByTestId('nav-session').click();
    await expect(page.getByTestId('log-entry')).toHaveCount(2);
    await page.getByRole('button', { name: 'Delete roll 1' }).click();
    await expect(page.getByTestId('log-entry')).toHaveCount(1);
    const toast = page.getByTestId('toast');
    await expect(page.getByRole('status').filter({ has: toast })).toContainText(
      'Roll removed',
    );
    await page.getByTestId('toast-undo').click();
    await expect(page.getByTestId('log-entry')).toHaveCount(2);
    await expect(toast).toBeHidden();
    // Back in the store, not only on screen.
    await page.reload();
    await expect(page.getByTestId('log-entry')).toHaveCount(2);
  });

  test('restores a deleted session with its rolls', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    await page.getByTestId('nav-session').click();
    const name = await page.getByTestId('session-name').inputValue();
    await page.getByTestId('session-delete').click();
    await page.getByTestId('session-delete-confirm').click();
    await expect(page.getByTestId('toast')).toContainText(name);
    await page.getByTestId('toast-undo').click();
    await expect(page.getByTestId('session-name')).toHaveValue(name);
    await expect(page.getByTestId('log-entry')).toHaveCount(1);
  });

  test('restores a deleted favourite', async ({ page }) => {
    await enableFeature(page, 'favourites');
    await page.goto('./');
    await page.getByTestId('favourite-name').fill('Fireball');
    await page.getByTestId('favourite-save').click();
    await expect(page.getByTestId('favourite')).toHaveCount(1);
    await page
      .getByRole('button', { name: 'Delete favourite Fireball' })
      .click();
    await expect(page.getByTestId('favourite')).toHaveCount(0);
    await page.getByTestId('toast-undo').click();
    await expect(page.getByTestId('favourite')).toHaveCount(1);
  });
});

test.describe('links', () => {
  test('a link puts dice in and rolls them, once', async ({ page }) => {
    await page.goto('?dice=5d6%2B22d100%2B20d20&roll=1');
    await expect(page.getByTestId('pool-builder-input')).toHaveValue(
      '5d6+22d100+20d20',
    );
    // Big totals carry a thousands separator ("1,260"), so read the digits only.
    const total = Number(
      (await page.getByTestId('roll-total').textContent())?.replace(/\D/g, ''),
    );
    expect(total).toBeGreaterThanOrEqual(47);
    expect(total).toBeLessThanOrEqual(2950);
    // The address is cleaned, so a reload does not roll again.
    await expect(page).toHaveURL(/\/DiceBuddy\/$/);
    await page.reload();
    expect(await logCount(page)).toBe(1);
  });

  test('a link without roll only puts the dice in, unencoded plus signs too', async ({
    page,
  }) => {
    await page.goto('?dice=2d8+1d4');
    await expect(page.getByTestId('pool-builder-input')).toHaveValue('2d8+1d4');
    await expect(page.getByTestId('roll-empty')).toBeVisible();
  });

  test('shared text is searched for dice', async ({ page }) => {
    await page.goto('?title=Attack&text=Longsword%3A%201d8%2B1d6%20slashing');
    await expect(page.getByTestId('pool-builder-input')).toHaveValue('1d8+1d6');
    await expect(page.getByTestId('roll-empty')).toBeVisible();
  });

  test('a calculator link asks its question', async ({ page }) => {
    await page.goto('calculator/?dice=3d6&atLeast=15');
    await expect(page.getByTestId('calc-builder-0-input')).toHaveValue('3d6');
    await expect(page.getByTestId('sum-value')).toHaveValue('15');
    await expect(page.getByTestId('calc-probability-0')).toContainText('9.3');
    await page.goto('calculator/?dice=4d6&dice=2d10&exactly=12');
    await expect(page.getByTestId('calc-builder-1-input')).toHaveValue('2d10');
    await expect(page.getByTestId('sum-value')).toHaveValue('12');
  });

  test('the home-screen shortcut starts a new session', async ({ page }) => {
    await page.goto('session/?new=1');
    await expect(page.getByTestId('session-name')).toBeVisible();
    await expect(page).toHaveURL(/\/session\/$/);
  });

  test('Copy link copies a link that opens the same dice', async ({
    page,
    context,
    baseURL,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('./');
    // A plain-http deploy has no clipboard: the app shows the link to copy by hand instead.
    const secure = await page.evaluate(() => window.isSecureContext);
    const expectCopied = async (link: string) => {
      const toast = page.getByTestId('toast');
      if (!secure) {
        await expect(toast).toContainText('Copying was not allowed');
        await expect(toast).toContainText(link);
        return;
      }
      await expect(toast).toContainText('Link copied');
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        link,
      );
    };

    await page.getByTestId('pool-builder-input').fill('4d6+2d10');
    await page.getByTestId('copy-link').click();
    await expectCopied(`${baseURL}?dice=4d6%2B2d10`);

    await page.goto('calculator/');
    await page.getByTestId('sum-value').fill('12');
    await page.getByTestId('copy-link').click();
    await expectCopied(`${baseURL}calculator/?dice=3d6&atLeast=12`);
  });

  test('the manifest offers shortcuts and a share target', async ({
    page,
    baseURL,
  }) => {
    const response = await page.request.get(`${baseURL}site.webmanifest`);
    const manifest = (await response.json()) as {
      shortcuts: { name: string; url: string }[];
      share_target: { action: string; method: string; params: object };
    };
    expect(manifest.shortcuts.map((s) => [s.name, s.url])).toEqual([
      ['Roll', './'],
      ['Calculator', 'calculator/'],
      ['Session', 'session/'],
      ['New session', 'session/?new=1'],
    ]);
    expect(manifest.share_target).toMatchObject({
      action: './',
      method: 'GET',
      params: { text: 'text' },
    });
  });

  test('links work offline', async ({ page, context, browserName }) => {
    test.skip(
      browserName !== 'chromium',
      'Service workers under test automation are reliable in Chromium only.',
    );
    await page.goto('./');
    test.skip(
      !(await page.evaluate(() => window.isSecureContext)),
      'No service worker outside a secure context.',
    );
    await page.evaluate(() =>
      navigator.serviceWorker.ready.then(() => undefined),
    );
    await page.reload();
    await expect
      .poll(() =>
        page.evaluate(() => navigator.serviceWorker.controller !== null),
      )
      .toBe(true);
    await context.setOffline(true);
    await page.goto('?dice=3d10&roll=1');
    await expect(page.getByTestId('pool-builder-input')).toHaveValue('3d10');
    await expect(page.getByTestId('roll-total')).toBeVisible();
    await page.goto('calculator/?dice=2d6&exactly=7');
    await expect(page.getByTestId('calc-probability-0')).toContainText('16.7');
    await context.setOffline(false);
  });
});

test.describe('quick roll', () => {
  test('rolls from another page without leaving it', async ({ page }) => {
    await page.goto('calculator/');
    await page.keyboard.press('q');
    const sheet = page.getByTestId('quick-roll');
    await expect(sheet).toBeVisible();
    await expect(page.getByTestId('quick-roll-input')).toHaveValue('2d6');
    await page.getByTestId('quick-roll-button').click();
    const total = Number(
      await page.getByTestId('quick-roll-total').textContent(),
    );
    expect(total).toBeGreaterThanOrEqual(2);
    expect(total).toBeLessThanOrEqual(12);
    await expect(page.getByTestId('quick-roll-exactly')).toContainText('%');
    await expect(page).toHaveURL(/\/calculator\/$/);
    await page.keyboard.press('Escape');
    expect(await logCount(page)).toBe(1);
  });

  test('opens from a long press (or right click) on the Roll tab', async ({
    page,
  }) => {
    await page.goto('help/');
    await page.getByTestId('nav-roll').click({ button: 'right' });
    await expect(page.getByTestId('quick-roll')).toBeVisible();
    await expect(page).toHaveURL(/\/help\/$/);
  });

  test('rolls a favourite picked in the sheet', async ({ page }) => {
    await enableFeature(page, 'favourites');
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('1d20+1d4');
    await page.getByTestId('favourite-name').fill('Attack');
    await page.getByTestId('favourite-save').click();
    await page.getByTestId('pool-builder-input').fill('2d6');
    await page.goto('help/');
    await openPaletteWithKeys(page);
    await paletteInput(page).fill('quick roll');
    await page.keyboard.press('Enter');
    await page
      .getByTestId('quick-roll-choice')
      .filter({ hasText: 'Attack' })
      .click();
    await expect(page.getByTestId('quick-roll-input')).toHaveValue('1d20+1d4');
    await page.getByTestId('quick-roll-button').click();
    await expect(page.getByTestId('quick-roll-result')).toContainText(
      '1d20+1d4',
    );
  });
});

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(WCAG_TAGS)
    .analyze();
  expect(
    violations.map(
      (v) =>
        `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
    ),
  ).toEqual([]);
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`power tools accessibility, ${theme} theme`, () => {
    test.use({ colorScheme: theme, reducedMotion: 'reduce' });

    test('the open palette, with and without results', async ({ page }) => {
      await page.goto('./');
      await openPaletteWithKeys(page);
      await expectNoViolations(page);
      await paletteInput(page).fill('3d6 >= 15');
      await expect(options(page).first()).toContainText('9.3');
      await expectNoViolations(page);
      await paletteInput(page).fill('qqqqzzzz');
      await expect(page.getByTestId('palette-empty')).toBeVisible();
      await expectNoViolations(page);
    });

    test('the shortcut sheet', async ({ page }) => {
      await page.goto('./');
      await page.keyboard.press('?');
      await expect(page.getByTestId('shortcut-sheet')).toBeVisible();
      await expectNoViolations(page);
    });

    test('the quick roll sheet and a toast', async ({ page }) => {
      await page.goto('./');
      await page.keyboard.press('q');
      await page.getByTestId('quick-roll-button').click();
      await expect(page.getByTestId('quick-roll-total')).toBeVisible();
      await expectNoViolations(page);
      await page.keyboard.press('Escape');
      await page.keyboard.press('z');
      await expect(page.getByTestId('toast-undo')).toBeVisible();
      await expectNoViolations(page);
    });
  });
}

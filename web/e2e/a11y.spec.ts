import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { WORLD_SKINS } from '../src/appearance/worldSkins';

import {
  chooseLook,
  enableFeature,
  expect,
  FEATURES,
  ROUTES,
  test,
} from './fixture';
import { fakePixelsDie } from './smartdiceFake';

/** WCAG 2.2 AA. */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function expectNoViolations(page: Page) {
  await page.waitForLoadState('networkidle');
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

async function rollOnce(page: Page) {
  await page.goto('./');
  await page.getByTestId('roll-button').click();
  await expect(page.getByTestId('roll-total')).toBeVisible();
  // The new result scrolled into view, which leaves the dice buttons above it half under the sticky header, and axe
  // counts a half-covered button as a small target wherever the page is scrolled to. Judged from the top, as loaded.
  await page.evaluate(() => window.scrollTo(0, 0));
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`accessibility, ${theme} theme`, () => {
    test.use({ colorScheme: theme, reducedMotion: 'reduce' });

    for (const route of ROUTES) {
      test(`/${route} has no WCAG violations`, async ({ page }) => {
        // Every extra on, so each page shows all it can; a roll first, so results and charts, not only empty states.
        await enableFeature(page, FEATURES);
        await rollOnce(page);
        await page.goto(route);
        await expectNoViolations(page);
      });
    }

    test('the open language menu has no WCAG violations', async ({ page }) => {
      await page.goto('./');
      await page.getByTestId('language-toggle').click();
      await expect(page.getByTestId('language-menu')).toBeVisible();
      await expectNoViolations(page);
    });

    test('a big mixed set: grouped result, save hint, session and calculator have no WCAG violations', async ({
      page,
    }) => {
      await page.goto('./');
      await page.getByTestId('pool-builder-input').fill('5d6+22d100+20d20');
      await page.getByTestId('roll-button').click();
      await expect(page.getByTestId('dice-group')).toHaveCount(3);
      await expect(page.getByTestId('save-set-hint')).toBeVisible();
      await expectNoViolations(page);
      await page.goto('session/');
      await page.getByText('Show every die').click();
      await expectNoViolations(page);
      await page.goto('calculator/');
      await page.getByTestId('calc-builder-0-input').fill('5d6+22d100+20d20');
      await expectNoViolations(page);
    });

    test('a connected smart die has no WCAG violations', async ({ page }) => {
      await page.addInitScript(fakePixelsDie);
      await enableFeature(page, 'smartDice');
      await page.goto('./');
      await page.getByTestId('smart-connect').click();
      await expect(page.getByTestId('smart-die-status')).toContainText(
        'Connected',
      );
      await page.evaluate(() => window.smartDie.roll(19));
      await expect(page.getByTestId('roll-total')).toHaveText('20');
      await expectNoViolations(page);
    });

    test('the game master panel and a loaded die have no WCAG violations', async ({
      page,
    }) => {
      await enableFeature(page, ['gameMaster', 'hiddenRolls', 'diceWorkshop']);
      await page.goto('dice/');
      await page.getByTestId('die-new').click();
      await page.getByTestId('die-name').fill('Lucky');
      await page
        .getByTestId('die-weights')
        .fill('1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 5');
      await expectNoViolations(page);
      await page.getByTestId('die-save').click();
      await expect(page.getByTestId('loaded-odds')).toBeVisible();
      // Filling the editor scrolled the page, and the shorter page after saving can leave a figure's info button half
      // under the sticky header, which axe counts as a too-small target. The page is judged from its top.
      await page.evaluate(() => window.scrollTo(0, 0));
      await expectNoViolations(page);
      // In jail, its title carries a red badge: white on the dark theme's light red failed the contrast minimum.
      await page.getByTestId('jail-toggle').click();
      await expect(page.getByTestId('jail-bars')).toBeVisible();
      await expectNoViolations(page);
      // A hidden roll to fudge, a result waiting and a limit: every part of the panel shows.
      await page.goto('./');
      await page.getByTestId('pool-builder-input').fill('2d6');
      await page.getByTestId('hidden-switch').check();
      await page.getByTestId('roll-button').click();
      await expect(page.getByTestId('hidden-result')).toBeVisible();
      await page.getByTestId('gm-open').click();
      await page.getByTestId('gm-next-add').click();
      await page.getByTestId('gm-open').click();
      await page.getByTestId('gm-limit-min').fill('13');
      await page.getByTestId('gm-limit-apply').click();
      await expect(page.getByTestId('gm-limit-problem')).toBeVisible();
      await expect(page.getByTestId('gm-fudge')).toBeVisible();
      await expect(page.getByTestId('gm-queue')).toBeVisible();
      await expectNoViolations(page);
    });

    test('the trophy cabinet with a moment, and the callout that links to it, have no WCAG violations', async ({
      page,
    }) => {
      await enableFeature(page, ['manualEntry', 'trophies']);
      await page.goto('./');
      await page.getByTestId('pool-builder-input').fill('3d6');
      await page.getByTestId('manual-switch').check();
      for (const position of [0, 1, 2])
        await page.getByTestId(`manual-face-${position}-6`).click();
      await page.getByTestId('manual-save').click();
      await expect(page.getByTestId('rare-trophy-link')).toBeVisible();
      await expectNoViolations(page);
      await page.goto('trophies/');
      await expect(page.getByTestId('trophy-moment')).toHaveCount(1);
      await expectNoViolations(page);
    });

    test('a switched-off page and the extras off have no WCAG violations', async ({
      page,
    }) => {
      await rollOnce(page);
      for (const route of ['dice/', 'table/', '']) {
        await page.goto(route);
        if (route) await expect(page.getByTestId('feature-off')).toBeVisible();
        await expectNoViolations(page);
      }
    });

    test('the odds quiz, a question and an answer with its chart, has no WCAG violations', async ({
      page,
    }) => {
      await enableFeature(page, 'learn');
      await page.goto('learn/#quiz');
      await expect(page.getByTestId('quiz-question')).toBeVisible();
      await expectNoViolations(page);
      const slider = page.getByTestId('quiz-slider');
      if (await slider.isVisible())
        await page.getByTestId('quiz-check').click();
      else await page.locator('[data-testid^="quiz-choice-"]').first().click();
      await expect(page.getByTestId('quiz-chart')).toBeVisible();
      await expect(page.getByTestId('quiz-score')).toBeVisible();
      await expectNoViolations(page);
    });
  });
}

/** Every other style, each with a different accent, so every theme and every accent is checked at least once. */
const LOOKS = [
  { palette: 'midnight', accent: 'sky' },
  { palette: 'aurora', accent: 'violet' },
  { palette: 'porcelain', accent: 'amber' },
  { palette: 'mono', accent: 'ink', scheme: 'light' },
  { palette: 'mono', accent: 'rose', scheme: 'dark' },
  { palette: 'graphite', accent: 'emerald', scheme: 'dark' },
] as const;

/** The pages people spend their time on, each with a result or a log to show. */
const MAIN_ROUTES = ['', 'session/', 'calculator/', 'settings/'] as const;

for (const look of LOOKS) {
  const name = `${look.palette}${'scheme' in look ? ` ${look.scheme}` : ''} with ${look.accent}`;
  test.describe(`accessibility, ${name}`, () => {
    test.use({ reducedMotion: 'reduce' });

    test('the main pages have no WCAG violations', async ({ page }) => {
      await chooseLook(page, look);
      await rollOnce(page);
      for (const route of MAIN_ROUTES) {
        await page.goto(route);
        await expect(page.locator('html')).toHaveAttribute(
          'data-palette',
          look.palette,
        );
        await expectNoViolations(page);
      }
    });
  });
}

/** The skin editor open, its contrast warning showing, with a skin of one's own on the page and its share dialog. */
for (const scheme of ['light', 'dark'] as const)
  test.describe(`accessibility, the skin editor, ${scheme}`, () => {
    test.use({ colorScheme: scheme, reducedMotion: 'reduce' });

    test('the editor, a skin of ones own and its share dialog have no WCAG violations', async ({
      page,
    }) => {
      await page.goto('settings/skins/');
      await page.getByTestId('skin-start-elven').click();
      // An accent too faint for the scheme's page, so the warning shows: yellow on light, navy on dark.
      await page
        .getByTestId('skin-colour-accent')
        .fill(scheme === 'light' ? '#ffff00' : '#000080');
      await expect(page.getByTestId('contrast-notice')).not.toBeEmpty();
      await expectNoViolations(page);
      await page.getByTestId('skin-save').click();
      await page.getByTestId('custom-skin-use').click();
      await expect(page.locator('html')).toHaveAttribute('data-skin', /^my-/);
      await expectNoViolations(page);
      await page.getByTestId('custom-skin-share').click();
      await expect(page.getByTestId('qr-code')).toBeVisible();
      await expectNoViolations(page);
    });
  });

/** Every world skin in both schemes, on the page a roll lands on and on Settings, where every skin is previewed. */
// One test per page: a skin, a roll and three pages checked in one test came near the 30 s test timeout.
for (const skin of WORLD_SKINS)
  for (const scheme of ['light', 'dark'] as const)
    test.describe(`accessibility, the ${skin.id} skin, ${scheme}`, () => {
      test.use({ colorScheme: scheme, reducedMotion: 'reduce' });

      for (const route of ['', 'session/', 'settings/'])
        test(`/${route} has no WCAG violations`, async ({ page }) => {
          await page.goto('settings/');
          await page.getByTestId(`skin-${skin.id}`).click();
          await expect(page.locator('html')).toHaveAttribute(
            'data-skin',
            skin.id,
          );
          // The roll page with a result on it, so the skin's numerals and cards are checked too.
          if (route === '') await rollOnce(page);
          else await page.goto(route);
          await expect(page.locator('html')).toHaveAttribute(
            'data-theme',
            scheme,
          );
          await expectNoViolations(page);
        });
    });

// And turned all the way up: the stronger pattern, the scenery, the frames and the bigger titles keep every text clear.
for (const skin of WORLD_SKINS)
  for (const scheme of ['light', 'dark'] as const)
    test.describe(`accessibility, the ${skin.id} skin all the way up, ${scheme}`, () => {
      test.use({ colorScheme: scheme, reducedMotion: 'reduce' });

      for (const route of ['', 'settings/'])
        test(`/${route} has no WCAG violations`, async ({ page }) => {
          await page.goto('settings/');
          await page.getByTestId(`skin-${skin.id}`).click();
          await page.getByTestId('setting-extreme').check();
          await expect(page.locator('html')).toHaveAttribute(
            'data-extreme',
            '',
          );
          if (route === '') await rollOnce(page);
          else await page.goto(route);
          await expect(page.locator('html')).toHaveAttribute(
            'data-extreme',
            '',
          );
          await expect(page.locator('html')).toHaveAttribute(
            'data-theme',
            scheme,
          );
          await expectNoViolations(page);
        });
    });

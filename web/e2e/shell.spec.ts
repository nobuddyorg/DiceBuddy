import { LANGUAGE_REGISTRY } from '../src/i18n/languages';
import {
  chooseLanguage,
  enableFeature,
  expect,
  test,
  whenReady,
} from './fixture';

// Also run against the live site after each deploy; see pages-deploy.yml.
const LIVE = { tag: '@live' };

test('switches to German and remembers it', async ({ page }) => {
  await page.goto('./');
  await chooseLanguage(page, 'de');
  await expect(page.getByTestId('roll-button')).toHaveText('Würfeln');
  await page.reload();
  await expect(page.getByTestId('roll-button')).toHaveText('Würfeln');
});

test.describe('the language menu', () => {
  test('lists every language by its own name and marks the current one', async ({
    page,
  }) => {
    await page.goto('./');
    const toggle = page.getByTestId('language-toggle');
    await expect(toggle).toHaveText('EN');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const menu = page.getByRole('menu');
    await expect(menu.getByRole('menuitemradio')).toHaveText(
      LANGUAGE_REGISTRY.map((entry) => entry.name),
    );
    for (const { code } of LANGUAGE_REGISTRY)
      await expect(page.getByTestId(`language-option-${code}`)).toHaveAttribute(
        'lang',
        code,
      );
    await expect(
      menu.getByRole('menuitemradio', { name: 'English' }),
    ).toHaveAttribute('aria-checked', 'true');
    await expect(
      menu.getByRole('menuitemradio', { name: 'Deutsch' }),
    ).toHaveAttribute('aria-checked', 'false');
    // A tap elsewhere closes it and changes nothing.
    await page.mouse.click(5, 300);
    await expect(menu).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('works from the keyboard alone', async ({ page }) => {
    await page.goto('./');
    const toggle = page.getByTestId('language-toggle');
    await toggle.focus();
    await page.keyboard.press('Enter');
    // Opens on the current language.
    await expect(page.getByTestId('language-option-en')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByTestId('language-option-de')).toBeFocused();
    await page.keyboard.press('Home');
    await expect(page.getByTestId('language-option-en')).toBeFocused();
    await page.keyboard.press('End');
    await expect(
      page.getByTestId(`language-option-${LANGUAGE_REGISTRY.at(-1)!.code}`),
    ).toBeFocused();
    // Escape closes it and gives focus back to the button.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(toggle).toBeFocused();
    // An arrow key opens it too; a letter moves to the language it starts.
    await page.keyboard.press('ArrowDown');
    await expect(page.getByTestId('language-option-en')).toBeFocused();
    await page.keyboard.press('d');
    await expect(page.getByTestId('language-option-de')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveText('DE');
    await expect(toggle).toHaveAccessibleName(/^Sprache: Deutsch\./);
    // Space picks as Enter does.
    await page.keyboard.press('Space');
    await page.keyboard.press('Home');
    await expect(page.getByTestId('language-option-en')).toBeFocused();
    await page.keyboard.press('Space');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(toggle).toBeFocused();
    // Tab leaves it, closed.
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('menu')).toHaveCount(0);
  });

  test('offers every language in Settings too', async ({ page }) => {
    await page.goto('settings/');
    const choice = page.getByTestId('settings-language');
    await expect(choice.getByRole('radio')).toHaveCount(
      LANGUAGE_REGISTRY.length,
    );
    await choice.getByText('Deutsch').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await expect(page.getByTestId('language-toggle')).toHaveText('DE');
  });
});

test.describe('the first visit', () => {
  // A Swiss browser that asks for a language the app does not have first: the next one it does have wins.
  test.beforeEach(async ({ context }) => {
    await context.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'languages', {
        get: () => ['xx-CH', 'de-CH', 'en-US'],
      });
    });
  });

  test(
    'opens in the first browser language the app has, before and after it loads',
    LIVE,
    async ({ context, page }) => {
      // Before any of the app's code runs, the head script alone sets it: a page of the context's own, without the
      // suite's wait for the app, as the app never starts here.
      const bare = await context.newPage();
      await bare.route('**/_next/static/**/*.js', (route) => route.abort());
      await bare.goto('./');
      await expect(bare.locator('html')).toHaveAttribute('lang', 'de');
      await expect(bare.getByTestId('roll-button')).toHaveText('Roll');
      await bare.close();
      // And the app agrees once it runs.
      await page.goto('./');
      await expect(page.getByTestId('roll-button')).toHaveText('Würfeln');
      await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    },
  );
});

test('the help page links the legal notice, named in the chosen language', async ({
  page,
}) => {
  await page.goto('help/');
  const link = page.getByTestId('legal-link');
  await expect(link).toHaveText('Legal notice');
  await expect(link).toHaveAttribute('href', 'https://nobuddy.org/about');
  await page.evaluate(() => localStorage.setItem('lang', 'de'));
  await page.reload();
  await expect(link).toHaveText('Impressum');
});

test('switches theme and remembers it', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  // System → light → dark: a few taps reach dark from any start.
  for (
    let tap = 0;
    tap < 3 &&
    (await page.locator('html').getAttribute('data-theme')) !== 'dark';
    tap++
  )
    await page.getByTestId('theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('the bottom bar reaches every area', LIVE, async ({ page }) => {
  await enableFeature(page, ['diceWorkshop', 'learn']);
  await page.goto('./');
  for (const [id, path] of [
    ['nav-session', 'session/'],
    ['nav-calculator', 'calculator/'],
    ['nav-dice', 'dice/'],
    ['nav-learn', 'learn/'],
    ['nav-roll', ''],
  ] as const) {
    await page.getByTestId(id).click();
    await expect(page).toHaveURL(
      new RegExp(`/${path.replace('/', '\\/')}(#.*)?$`),
    );
    await expect(page.getByTestId(id)).toHaveAttribute('aria-current', 'page');
  }
});

test(
  'the app works offline after the first visit',
  LIVE,
  async ({ page, context, browserName }) => {
    test.skip(
      browserName !== 'chromium',
      'Service workers under test automation are reliable in Chromium only.',
    );
    await page.goto('./');
    await page.evaluate(() =>
      navigator.serviceWorker.ready.then(() => undefined),
    );
    // The worker precaches every page at install; wait until it controls this page.
    await page.reload();
    await expect
      .poll(() =>
        page.evaluate(() => navigator.serviceWorker.controller !== null),
      )
      .toBe(true);
    await context.setOffline(true);
    await page.goto('calculator/');
    await expect(page.getByTestId('chances')).toBeVisible();
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
    await context.setOffline(false);
  },
);

test.describe('opening the app on a German phone', () => {
  test.use({ locale: 'de-DE' });

  test(
    'shows each page in German from its first frame, and nothing moves once it is there',
    LIVE,
    async ({ page }) => {
      // Two extras on: their tabs come from what the device saved, so they are there only once that is read.
      await enableFeature(page, ['diceWorkshop', 'learn']);
      // Every frame from the first one: is any English on screen (innerText leaves out what is hidden), and how far
      // does what is visible move?
      await page.addInitScript(() => {
        const opening = { english: [] as string[], shift: 0 };
        Object.assign(window, { opening });
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries())
            opening.shift += (
              entry as PerformanceEntry & { value: number }
            ).value;
        }).observe({ type: 'layout-shift', buffered: true });
        const look = () => {
          const english = /\b(Your dice|Session|Calculator|Settings)\b/.exec(
            document.body?.innerText ?? '',
          );
          if (english) opening.english.push(english[0]);
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
      for (const route of ['', 'session/', 'settings/']) {
        await page.goto(route);
        await whenReady(page);
        await expect(page.locator('html')).not.toHaveAttribute('data-booting');
        await expect(page.getByTestId('nav-learn')).toBeVisible();
        // A moment on screen, for anything that would still move.
        await page.waitForTimeout(500);
        const opening = await page.evaluate(
          () =>
            (
              window as unknown as {
                opening: { english: string[]; shift: number };
              }
            ).opening,
        );
        expect(opening.english, `/${route}`).toEqual([]);
        expect(opening.shift, `/${route}`).toBeLessThan(0.001);
      }
    },
  );
});

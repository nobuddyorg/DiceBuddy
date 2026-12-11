import type { Page } from '@playwright/test';

import { WORLD_SKINS } from '../src/lib/worldSkins';

import { chooseLook, expect, test } from './fixture';

/** Picks a world skin in Settings → Appearance and waits until it is on the page and stored for the head script. */
async function chooseSkin(page: Page, skin: string) {
  await page.goto('settings/');
  await page.getByTestId(`skin-${skin}`).click();
  const html = page.locator('html');
  if (skin === 'none') await expect(html).not.toHaveAttribute('data-skin');
  else await expect(html).toHaveAttribute('data-skin', skin);
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('appearance') ?? ''))
    .toContain(`"skin":"${skin}"`);
}

/** What the page shows of a skin: its fonts loaded, its artwork on the cards, the page and under the title. */
function skinLook(page: Page) {
  return page.evaluate(() => {
    const surface = document.querySelector('.surface')!;
    const title = document.querySelector('h1:not(.sr-only)')!;
    return {
      fonts: [...document.fonts]
        .filter((face) => face.status === 'loaded')
        .map((face) => face.family.replace(/["']/g, '')),
      fontRules: document.getElementById('skin-fonts')?.textContent ?? null,
      ornament: getComputedStyle(surface).backgroundImage,
      pattern: getComputedStyle(document.documentElement).backgroundImage,
      flourish: getComputedStyle(title, '::after').backgroundImage,
      heading: getComputedStyle(title).fontFamily,
    };
  });
}

test.describe('world skins', () => {
  test.use({ colorScheme: 'dark' });

  // One test per skin: choosing, reloading and checking all five in one test outgrew the 30 s test timeout.
  for (const skin of WORLD_SKINS) {
    test(`${skin.id} dresses the page in its fonts and artwork, and survives a reload`, async ({
      page,
    }) => {
      const html = page.locator('html');
      await chooseSkin(page, skin.id);
      await expect(html).toHaveAttribute('data-pick-effect', skin.effect);
      await page.reload();
      await expect(html).toHaveAttribute('data-skin', skin.id);
      await expect(
        page.getByTestId(`skin-${skin.id}`).locator('input'),
      ).toBeChecked();
      // The font files come from this origin (the fixture fails any other) and are loaded.
      await expect
        .poll(async () => (await skinLook(page)).fonts)
        .toEqual(
          expect.arrayContaining([
            skin.font.display.family,
            skin.font.numeral.family,
          ]),
        );
      const look = await skinLook(page);
      expect(look.fontRules).toContain(
        `/skins/fonts/${skin.font.display.file}`,
      );
      expect(look.heading).toContain(skin.font.display.family);
      // Two corner ornaments on every card, the pattern over the page, the flourish under the title.
      expect(look.ornament.match(/data:image\/svg\+xml/g)).toHaveLength(2);
      expect(look.pattern).toContain('data:image/svg+xml');
      expect(look.flourish).toContain('data:image/svg+xml');
    });
  }

  test('None brings back the look as it was', async ({ page }) => {
    await page.goto('settings/');
    const before = await skinLook(page);
    expect(before.fontRules).toBeNull();
    expect(before.ornament).toBe('none');
    expect(before.flourish).toBe('none');
    const html = page.locator('html');
    await chooseSkin(page, 'western');
    await page.reload();
    await expect(html).toHaveAttribute('data-skin', 'western');
    await chooseSkin(page, 'none');
    await expect(html).not.toHaveAttribute('data-pick-effect');
    await page.reload();
    expect(await skinLook(page)).toEqual(before);
    await expect(html).toHaveAttribute('data-palette', 'graphite');
  });

  test('a skin sets the colours over any style, in light and dark alike, and its own sound', async ({
    page,
  }) => {
    await chooseLook(page, { palette: 'midnight', scheme: 'light' });
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await page.getByTestId('skin-elven').click();
    // Every skin comes in both schemes: the light choice applies again.
    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect(page.getByTestId('skin-overrides')).toBeVisible();
    await expect(page.getByTestId('palette-fixed-scheme')).toBeHidden();
    // The page's colours ease over, so the background is read once it has arrived.
    await expect
      .poll(() =>
        page.evaluate(
          () => getComputedStyle(document.documentElement).backgroundColor,
        ),
      )
      .toBe('rgb(241, 245, 239)');
    await expect(page.getByTestId('sound-set-by-skin')).toBeVisible();
    await expect(page.getByTestId('setting-sound-pack')).toBeHidden();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!
              .content,
        ),
      )
      .toBe('#f1f5ef');
    await page.getByTestId('skin-none').click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByTestId('setting-sound-pack')).toBeVisible();
    await expect(page.getByTestId('sound-pack-classic')).toBeChecked();
  });

  test('a chosen skin’s fonts are kept for offline use', async ({
    page,
    context,
    browserName,
  }) => {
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
    await chooseSkin(page, 'western');
    await expect
      .poll(() =>
        page.evaluate(async () =>
          (await (await caches.open('dicebuddy-skins-v1')).keys()).map(
            (request) => new URL(request.url).pathname.split('/').pop(),
          ),
        ),
      )
      .toEqual(['rye-latin-400-normal.woff2']);
    await context.setOffline(true);
    await page.reload();
    await expect
      .poll(() =>
        page.evaluate(() =>
          [...document.fonts].some(
            (face) => face.family.includes('Rye') && face.status === 'loaded',
          ),
        ),
      )
      .toBe(true);
    await context.setOffline(false);
  });
});

test.describe('cosmic horror’s motion', () => {
  /** The running animations of the tentacles. */
  const tentacleMotion = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll('.tentacle')].map(
        (element) => getComputedStyle(element).animationName,
      ),
    );

  // The moving layers sit behind every page, so these stay on Settings: navigating away from a page in motion is slow
  // on the software renderer the tests run on.
  test.describe('with motion welcome', () => {
    test.use({ reducedMotion: 'no-preference' });

    test('the tentacles sway, each to its own rhythm, until animations are reduced in Settings', async ({
      page,
    }) => {
      await chooseSkin(page, 'cosmic-horror');
      await expect(page.locator('.tentacle')).toHaveCount(3);
      expect(await tentacleMotion(page)).toEqual([
        'tentacle-sway',
        'tentacle-sway',
        'tentacle-reach',
      ]);
      await page.getByTestId('setting-reduce-motion').check();
      await expect(page.locator('html')).toHaveAttribute(
        'data-motion',
        'reduce',
      );
      expect(await tentacleMotion(page)).toEqual(['none', 'none', 'none']);
    });

    test('no other skin brings tentacles, and None takes every moving layer away', async ({
      page,
    }) => {
      await chooseSkin(page, 'dwarf');
      await expect(page.locator('.skin-forge .spark')).toHaveCount(10);
      await expect(page.locator('.tentacle')).toHaveCount(0);
      await page.getByTestId('skin-none').click();
      await expect(page.locator('html')).not.toHaveAttribute('data-skin');
      await expect(page.locator('.skin-layer')).toHaveCount(0);
    });
  });

  test('the tentacles hold still when the system asks for reduced motion', async ({
    page,
  }) => {
    await chooseSkin(page, 'cosmic-horror');
    await page.goto('./');
    await expect(page.locator('.tentacle')).toHaveCount(3);
    expect(await tentacleMotion(page)).toEqual(['none', 'none', 'none']);
  });
});

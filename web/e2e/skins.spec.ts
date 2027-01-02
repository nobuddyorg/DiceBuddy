import type { Page } from '@playwright/test';

import { WORLD_SKINS } from '../src/appearance/worldSkins';

import { chooseLook, expect, storedRecords, test } from './fixture';

/** Picks a world skin in Settings → Appearance and waits until it is on the page and stored for the head script. */
async function chooseSkin(page: Page, skin: string) {
  await page.goto('settings/');
  // With motion, the browser first takes a picture of the page for the circle the look opens in. Without a graphics
  // card that took a CI runner five seconds, and these tests are about the skin, so it is chosen without.
  const moving = await page.evaluate(
    () => !matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  if (moving) await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByTestId(`skin-${skin}`).click();
  const html = page.locator('html');
  if (skin === 'none') await expect(html).not.toHaveAttribute('data-skin');
  else await expect(html).toHaveAttribute('data-skin', skin);
  if (moving) await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('appearance') ?? ''))
    .toContain(`"skin":"${skin}"`);
}

/**
 * Turns the 3D dice off from Settings and waits until that is stored. A test of how a total appears need not pay for a
 * throw, which on a phone's software renderer can take most of a test's time.
 */
async function withoutDice3d(page: Page) {
  await page.getByTestId('setting-dice3d').uncheck();
  // Saved in the background: the next page could otherwise load before it is stored.
  await expect
    .poll(async () => {
      const [record] = await storedRecords<{ value?: { dice3d?: boolean } }>(
        page,
        'settings',
      );
      return record?.value?.dice3d;
    })
    .toBe(false);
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

test.describe('cyberpunk’s rain', () => {
  /** The running animations of the moving layer: the sign, the scan line and the rain. */
  const rainMotion = (page: Page) =>
    page.evaluate(() =>
      [
        ...new Set(
          [
            ...document.querySelectorAll(
              '.skin-rain :is(.neon-sign, .scan-line, .raindrop)',
            ),
          ].map((element) => getComputedStyle(element).animationName),
        ),
      ].sort(),
    );

  test.describe('with motion welcome', () => {
    test.use({ reducedMotion: 'no-preference' });

    test('falls under a flickering sign and a sweeping scan line, twice as hard all the way up, and holds still once animations are reduced', async ({
      page,
    }) => {
      await chooseSkin(page, 'cyberpunk');
      await expect(page.locator('.raindrop')).toHaveCount(12);
      await expect(page.locator('.neon-sign')).toHaveCount(1);
      expect(await rainMotion(page)).toEqual([
        'neon-flicker',
        'rain-fall',
        'scan-sweep',
      ]);
      await goAllTheWay(page);
      await expect(page.locator('.raindrop')).toHaveCount(24);
      await expect(page.locator('.neon-sign')).toHaveCount(2);
      await page.getByTestId('setting-reduce-motion').check();
      await expect(page.locator('html')).toHaveAttribute(
        'data-motion',
        'reduce',
      );
      await expect(page.locator('.raindrop')).toHaveCount(12);
      expect(await rainMotion(page)).toEqual(['none']);
    });
  });

  test('holds still when the system asks for reduced motion', async ({
    page,
  }) => {
    await chooseSkin(page, 'cyberpunk');
    await expect(page.locator('.raindrop')).toHaveCount(12);
    expect(await rainMotion(page)).toEqual(['none']);
  });
});

test.describe('arcane’s motion', () => {
  /** The running animations of the stars and the rune circles. */
  const skyMotion = (page: Page) =>
    page.evaluate(() =>
      [
        ...document.querySelectorAll(
          '.skin-stars .twinkle, .skin-stars .rune-circle',
        ),
      ].map((element) => getComputedStyle(element).animationName),
    );

  test.describe('with motion welcome', () => {
    test.use({ reducedMotion: 'no-preference' });

    test('the stars twinkle and the rune circle turns, until animations are reduced in Settings', async ({
      page,
    }) => {
      await chooseSkin(page, 'arcane');
      await expect(page.locator('.skin-stars .twinkle')).toHaveCount(15);
      await expect(page.locator('.rune-circle')).toHaveCount(1);
      const moving = await skyMotion(page);
      expect(new Set(moving)).toEqual(new Set(['twinkle', 'rune-turn']));
      await page.getByTestId('setting-reduce-motion').check();
      await expect(page.locator('html')).toHaveAttribute(
        'data-motion',
        'reduce',
      );
      expect(new Set(await skyMotion(page))).toEqual(new Set(['none']));
    });

    test('turned all the way up, more stars, a second circle and shooting stars', async ({
      page,
    }) => {
      await chooseSkin(page, 'arcane');
      await goAllTheWay(page);
      await expect(page.locator('.skin-stars .twinkle')).toHaveCount(23);
      await expect(page.locator('.rune-circle')).toHaveCount(2);
      await expect(page.locator('.shooting-star')).toHaveCount(2);
    });
  });

  test('the sky holds still when the system asks for reduced motion', async ({
    page,
  }) => {
    await chooseSkin(page, 'arcane');
    await goAllTheWay(page);
    await expect(page.locator('.skin-stars .twinkle')).toHaveCount(15);
    await expect(page.locator('.shooting-star')).toHaveCount(0);
    expect(new Set(await skyMotion(page))).toEqual(new Set(['none']));
  });
});

/** Turns the skin on screen all the way up in Settings, and waits until that is stored for the head script. */
async function goAllTheWay(page: Page) {
  await page.getByTestId('setting-extreme').check();
  await expect(page.locator('html')).toHaveAttribute('data-extreme', '');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('appearance') ?? ''))
    .toContain('"extreme":true');
}

/** What going all the way shows on Settings: the artwork over the page, a card's frame and ornaments, the title. */
function extremeLook(page: Page) {
  return page.evaluate(() => {
    const card = document.querySelector('.card')!;
    const title = document.querySelector('h1:not(.sr-only)')!;
    const art = (image: string) =>
      image.match(/data:image\/svg\+xml/g)?.length ?? 0;
    const root = getComputedStyle(document.documentElement);
    return {
      page: art(root.backgroundImage),
      frame: getComputedStyle(card).outlineStyle,
      ornaments: art(getComputedStyle(card).backgroundImage),
      title: parseFloat(getComputedStyle(title).fontSize),
      pointer: root.cursor.startsWith('url('),
    };
  });
}

test.describe('going all the way', () => {
  test.use({ colorScheme: 'dark' });

  test('is offered only with a skin on, turns it up, survives a reload and waits while no skin is on', async ({
    page,
  }) => {
    await page.goto('settings/');
    await expect(page.getByTestId('setting-extreme')).toHaveCount(0);
    await chooseSkin(page, 'dwarf');
    const extreme = page.getByTestId('setting-extreme');
    await expect(extreme).not.toBeChecked();
    const html = page.locator('html');
    await expect(html).not.toHaveAttribute('data-extreme');
    const before = await extremeLook(page);
    expect(before).toMatchObject({
      page: 1,
      frame: 'none',
      ornaments: 2,
      pointer: false,
    });

    await goAllTheWay(page);
    // The pattern stronger and the scenery under it, a double groove round each card, its ornaments drawn twice.
    const after = await extremeLook(page);
    expect(after).toMatchObject({
      page: 2,
      frame: 'double',
      ornaments: 4,
      pointer: true,
    });
    // Bigger once the page's style transitions have run their (near-zero) course.
    await expect
      .poll(async () => (await extremeLook(page)).title)
      .toBeGreaterThan(before.title);
    const settled = await extremeLook(page);

    // Set before first paint: the same at once after a reload.
    await page.reload();
    await expect(html).toHaveAttribute('data-extreme', '');
    await expect(extreme).toBeChecked();
    expect(await extremeLook(page)).toEqual(settled);

    // No skin, nothing to turn up; the choice waits for the next skin.
    await chooseSkin(page, 'none');
    await expect(html).not.toHaveAttribute('data-extreme');
    await expect(extreme).toHaveCount(0);
    await page.reload();
    await expect(html).not.toHaveAttribute('data-extreme');
    await chooseSkin(page, 'western');
    await expect(html).toHaveAttribute('data-extreme', '');
    expect((await extremeLook(page)).frame).toBe('dashed');
  });

  test('frames each world in its own way', async ({ page }) => {
    await chooseSkin(page, 'elven');
    await goAllTheWay(page);
    const frames: Record<string, string> = {};
    for (const skin of WORLD_SKINS) {
      await page.getByTestId(`skin-${skin.id}`).click();
      await expect(page.locator('html')).toHaveAttribute('data-skin', skin.id);
      frames[skin.id] = (await extremeLook(page)).frame;
    }
    expect(frames).toEqual({
      dwarf: 'double',
      elven: 'solid',
      dragon: 'none',
      'cosmic-horror': 'dotted',
      western: 'dashed',
      ocean: 'groove',
      desert: 'groove',
      cyberpunk: 'solid',
      arcane: 'groove',
    });
  });

  test.describe('with motion welcome', () => {
    test.use({ reducedMotion: 'no-preference' });

    test('brings more to the moving layer and strikes each total, and adds nothing once animations are reduced', async ({
      page,
    }) => {
      await chooseSkin(page, 'cosmic-horror');
      await goAllTheWay(page);
      await expect(page.locator('.tentacle')).toHaveCount(5);
      await expect(page.locator('.abyss-eye')).toHaveCount(1);
      // The strike is the total's own; 3D dice would only spend the test's time on a software renderer.
      await withoutDice3d(page);
      await page.goto('./');
      await page.getByTestId('roll-button').click();
      const total = page.getByTestId('roll-total');
      await expect(total).toBeVisible();
      await expect(total).toHaveCSS('animation-name', 'abyss-warp');

      await page.goto('settings/');
      await page.getByTestId('setting-reduce-motion').check();
      await expect(page.locator('.tentacle')).toHaveCount(3);
      await expect(page.locator('.abyss-eye')).toHaveCount(0);
      await page.goto('./');
      await page.getByTestId('roll-button').click();
      await expect(total).toBeVisible();
      await expect(total).toHaveCSS('animation-name', 'none');
    });
  });

  test('adds no motion when the system asks for reduced motion', async ({
    page,
  }) => {
    await chooseSkin(page, 'western');
    await goAllTheWay(page);
    await expect(page.locator('.skin-dust')).toHaveCount(1);
    await expect(page.locator('.tumbleweed')).toHaveCount(0);
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toHaveCSS(
      'animation-name',
      'none',
    );
  });

  test.describe('in the desert, with motion welcome', () => {
    test.use({ reducedMotion: 'no-preference' });

    test('blows more sand across the page and raises each total like the sun, and holds still once animations are reduced', async ({
      page,
    }) => {
      await chooseSkin(page, 'desert');
      await expect(page.locator('.skin-heat .grain')).toHaveCount(7);
      await expect(page.locator('.sand-gust')).toHaveCount(0);
      await goAllTheWay(page);
      await expect(page.locator('.skin-heat .grain')).toHaveCount(13);
      await expect(page.locator('.sand-gust')).toHaveCount(1);
      await expect(page.locator('.heat-haze')).toHaveCSS(
        'animation-name',
        'haze-waver',
      );
      await withoutDice3d(page);
      await page.goto('./');
      await page.getByTestId('roll-button').click();
      const total = page.getByTestId('roll-total');
      await expect(total).toBeVisible();
      await expect(total).toHaveCSS('animation-name', 'sun-rise');

      await page.goto('settings/');
      await page.getByTestId('setting-reduce-motion').check();
      await expect(page.locator('.sand-gust')).toHaveCount(0);
      await expect(page.locator('.heat-haze')).toHaveCSS(
        'animation-name',
        'none',
      );
    });
  });

  test('draws no scenery when the system asks for less transparency', async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName !== 'chromium',
      'Emulating prefers-reduced-transparency is a Chromium DevTools feature.',
    );
    await chooseSkin(page, 'dragon');
    await goAllTheWay(page);
    const background = () =>
      page.evaluate(
        () => getComputedStyle(document.documentElement).backgroundImage,
      );
    expect((await extremeLook(page)).page).toBe(2);
    // The vignette's dark edge.
    expect(await background()).toContain('rgba(0, 0, 0, 0.5)');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
    });
    // The pattern as it is without going all the way, and nothing else drawn over the page.
    expect((await extremeLook(page)).page).toBe(1);
    expect(await background()).not.toContain('rgba(0, 0, 0, 0.5)');
  });
});

test.describe('ocean’s motion', () => {
  test.use({ reducedMotion: 'no-preference' });

  /** The running animations of the light falling through the water and of the bubbles. */
  const tideMotion = (page: Page) =>
    page.evaluate(() => [
      ...new Set(
        [...document.querySelectorAll('.tide-ray, .bubble')].map(
          (element) => getComputedStyle(element).animationName,
        ),
      ),
    ]);

  test('the light sways and bubbles rise, more of them and a school of fish all the way up, and all of it holds still once animations are reduced', async ({
    page,
  }) => {
    await chooseSkin(page, 'ocean');
    await expect(page.locator('.skin-tide .tide-ray')).toHaveCount(3);
    await expect(page.locator('.skin-tide .bubble')).toHaveCount(8);
    await expect(page.locator('.fish-school')).toHaveCount(0);
    expect(await tideMotion(page)).toEqual(['ray-sway', 'bubble-rise']);
    await goAllTheWay(page);
    await expect(page.locator('.skin-tide .bubble')).toHaveCount(16);
    await expect(page.locator('.fish-school')).toHaveCSS(
      'animation-name',
      'school-across',
    );
    await withoutDice3d(page);
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    const total = page.getByTestId('roll-total');
    await expect(total).toBeVisible();
    await expect(total).toHaveCSS('animation-name', 'tide-surface');

    await page.goto('settings/');
    await page.getByTestId('setting-reduce-motion').check();
    await expect(page.locator('.skin-tide .bubble')).toHaveCount(8);
    await expect(page.locator('.fish-school')).toHaveCount(0);
    expect(await tideMotion(page)).toEqual(['none']);
  });
});

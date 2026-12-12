import type { Page } from '@playwright/test';

import { chooseLook, expect, test } from './fixture';

/** Records every value <html> takes for the look's attributes, from the moment the document exists. */
async function recordAttributes(page: Page) {
  await page.addInitScript(() => {
    const seen: Record<string, (string | null)[]> = {};
    (window as unknown as { __seen: typeof seen }).__seen = seen;
    new MutationObserver((records) => {
      for (const record of records) {
        if (record.target !== document.documentElement || !record.attributeName)
          continue;
        (seen[record.attributeName] ??= []).push(
          document.documentElement.getAttribute(record.attributeName),
        );
      }
    }).observe(document, { attributes: true, subtree: true });
  });
}

const seen = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __seen: Record<string, string[]> }).__seen,
  );

/** Every roll shows its lowest faces: 2d6 lands on 1 + 1, a total with a 1-in-36 tail, so the result is rare. */
async function lowRolls(page: Page) {
  await page.addInitScript(() => {
    crypto.getRandomValues = <T extends ArrayBufferView | null>(
      array: T,
    ): T => {
      if (array) new Uint8Array(array.buffer).fill(0);
      return array;
    };
  });
}

test.describe('appearance', () => {
  test.use({ colorScheme: 'light' });

  test('a chosen style and accent survive a reload, set before the page hydrates and never changed after', async ({
    page,
  }) => {
    await chooseLook(page, { palette: 'midnight', accent: 'emerald' });
    await recordAttributes(page);
    await page.reload();
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-palette', 'midnight');
    await expect(html).toHaveAttribute('data-accent', 'emerald');
    // Midnight is dark whatever the light/dark choice: the system here asks for light.
    await expect(html).toHaveAttribute('data-theme', 'dark');
    // The head script set each once, before the first paint; hydration and the saved settings changed nothing.
    const values = await seen(page);
    expect(values['data-palette']).toEqual(['midnight']);
    expect(values['data-accent']).toEqual(['emerald']);
    expect(values['data-theme']).toEqual(['dark']);
    // The static HTML itself has none of them: it is the head script that put them there.
    const served = await (await page.request.get(page.url())).text();
    expect(served).not.toMatch(/<html[^>]*data-palette/);
  });

  test('a one-scheme style keeps its scheme and the light/dark choice comes back with the next style', async ({
    page,
  }) => {
    await chooseLook(page, { palette: 'porcelain', scheme: 'dark' });
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect(page.getByTestId('palette-fixed-scheme')).toBeVisible();
    await page.getByTestId('palette-mono').click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(html).toHaveAttribute('data-palette', 'mono');
    await expect(page.getByTestId('palette-fixed-scheme')).toBeHidden();
  });

  test('the browser chrome takes the style’s background', async ({ page }) => {
    await chooseLook(page, { palette: 'aurora' });
    await page.goto('./');
    await expect
      .poll(() =>
        page
          .locator('meta[name="theme-color"]')
          .evaluateAll((metas) =>
            metas.map((meta) => meta.getAttribute('content')),
          ),
      )
      .toEqual(['#0a0910', '#0a0910']);
  });

  test('grain and reduced animations are switched in Settings and remembered', async ({
    page,
  }) => {
    await page.goto('settings/');
    const html = page.locator('html');
    await page.getByTestId('setting-grain').check();
    await page.getByTestId('setting-reduce-motion').check();
    await expect(html).toHaveAttribute('data-grain', '');
    await expect(html).toHaveAttribute('data-motion', 'reduce');
    await page.reload();
    await expect(html).toHaveAttribute('data-grain', '');
    await expect(html).toHaveAttribute('data-motion', 'reduce');
    await expect(page.getByTestId('setting-reduce-motion')).toBeChecked();
    await page.getByTestId('setting-grain').uncheck();
    await expect(html).not.toHaveAttribute('data-grain');
  });

  test('Aurora’s moving background is there only under Aurora, and pauses while the tab is hidden', async ({
    page,
  }) => {
    await page.goto('./');
    await expect(page.locator('.aurora')).toHaveCount(0);
    await chooseLook(page, { palette: 'aurora' });
    await page.goto('./');
    await expect(page.locator('.aurora')).toHaveCount(3);
    const ambient = page.locator('.ambient');
    await expect(ambient).not.toHaveAttribute('data-paused');
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', {
        configurable: true,
        get: () => true,
      });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(ambient).toHaveAttribute('data-paused');
    await expect(page.locator('.aurora').first()).toHaveCSS(
      'animation-play-state',
      'paused',
    );
  });

  test('the ambient background causes no long tasks on a slow phone', async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName !== 'chromium',
      'CPU throttling is a Chromium DevTools feature.',
    );
    await chooseLook(page, { palette: 'aurora' });
    await page.goto('settings/');
    await page.getByTestId('setting-grain').check();
    await page.goto('./');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    // Settle, then watch three seconds of the page sitting there with the mesh drifting.
    await page.waitForTimeout(1_000);
    const longTasks = await page.evaluate(
      () =>
        new Promise<number[]>((resolve) => {
          const durations: number[] = [];
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries())
              durations.push(entry.duration);
          }).observe({ type: 'longtask' });
          setTimeout(() => resolve(durations), 3_000);
        }),
    );
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    expect(longTasks).toEqual([]);
  });
});

test('the header, the bottom bar and dialogs turn solid when the system asks for less transparency', async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Emulating prefers-reduced-transparency is a Chromium DevTools feature.',
  );
  const SURFACES = ['header.glass', 'nav.glass', 'dialog[open]'];
  /** How see-through each surface is: whether its background lets anything through, and whether it blurs what is behind. */
  const surfaces = () =>
    page.evaluate((selectors) => {
      const alpha = (colour: string) =>
        Number(
          /\/\s*([\d.]+)\)$/.exec(colour)?.[1] ??
            /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)$/.exec(colour)?.[1] ??
            1,
        );
      return selectors.map((selector) => {
        const element = document.querySelector(selector)!;
        const style = getComputedStyle(element);
        const blurs = [style, getComputedStyle(element, '::backdrop')].some(
          (layer) => layer.backdropFilter.includes('blur'),
        );
        return { selector, solid: alpha(style.backgroundColor) === 1, blurs };
      });
    }, SURFACES);
  const openDialog = async () => {
    await page.goto('session/');
    await page.getByTestId('session-new').click();
    await page.getByTestId('session-delete').click();
    await expect(page.getByTestId('session-delete-dialog')).toBeVisible();
  };

  // As designed: frosted glass over the page.
  await openDialog();
  expect(await surfaces()).toEqual(
    SURFACES.map((selector) => ({ selector, solid: false, blurs: true })),
  );
  // From the next page on, as when the system setting is on before the app opens.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
  });
  await page.keyboard.press('Escape');
  await openDialog();
  expect(await surfaces()).toEqual(
    SURFACES.map((selector) => ({ selector, solid: true, blurs: false })),
  );
});

test.describe('rare rolls', () => {
  test.describe('with motion', () => {
    test.use({ reducedMotion: 'no-preference' });

    test('a rare roll is celebrated once, and the celebration clears itself', async ({
      page,
    }) => {
      await lowRolls(page);
      await page.goto('./');
      // Notes whether the celebration ever shows while 3D dice are still on screen, where it would play unseen.
      await page.evaluate(() => {
        const marks = window as unknown as { celebratedMidThrow?: boolean };
        marks.celebratedMidThrow = false;
        new MutationObserver(() => {
          if (
            document.querySelector('[data-testid="rare-celebration"]') &&
            document.querySelector(
              '[data-testid="dice-3d"]:not([data-state="fading"])',
            )
          )
            marks.celebratedMidThrow = true;
        }).observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-state'],
        });
      });
      await page.getByTestId('roll-button').click();
      // With motion on, the 3D dice land first (a few seconds on a software renderer), then the roll is celebrated.
      await expect(page.getByTestId('rare-callout')).toBeVisible({
        timeout: 15_000,
      });
      const celebration = page.getByTestId('rare-celebration');
      await expect(celebration).toBeAttached({ timeout: 15_000 });
      expect(
        await page.evaluate(
          () =>
            (window as unknown as { celebratedMidThrow?: boolean })
              .celebratedMidThrow,
        ),
      ).toBe(false);
      await expect(celebration).toHaveAttribute('aria-hidden', 'true');
      await expect(celebration).not.toBeAttached({ timeout: 4_000 });
    });
  });

  test.describe('with reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('a rare roll is only called out in words', async ({ page }) => {
      await lowRolls(page);
      await page.goto('./');
      await page.getByTestId('roll-button').click();
      await expect(page.getByTestId('rare-callout')).toBeVisible();
      await page.waitForTimeout(500);
      await expect(page.getByTestId('rare-celebration')).toHaveCount(0);
    });
  });
});

test.describe('page transitions', () => {
  test('moving along the bottom bar keeps the bar and header in place and lands on the page', async ({
    page,
  }) => {
    await page.goto('./');
    const header = await page.locator('header').boundingBox();
    await page.getByTestId('nav-calculator').click();
    await expect(page).toHaveURL(/\/calculator\/$/);
    await expect(page.getByTestId('nav-calculator')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(await page.locator('header').boundingBox()).toEqual(header);
    await page.getByTestId('nav-roll').click();
    await expect(page.getByTestId('roll-button')).toBeVisible();
    // Nothing left of the transition: no overlay keeps swallowing taps.
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
  });
});

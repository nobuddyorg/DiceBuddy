import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';

import { enableFeature, expect, test, whenReady } from './fixture';

/**
 * WCAG 2.2 AA, as the shared accessibility suite checks every route. From the top of the page, as that suite does: after
 * the test's clicks the page can sit where a control is half under the sticky header, which axe's target-size rule then
 * counts as covered, and where that is depends on the fonts and the moment.
 */
async function expectNoViolations(page: Page) {
  await page.evaluate(() => window.scrollTo(0, 0));
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map(
      (v) =>
        `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
    ),
  ).toEqual([]);
}

/**
 * The overlay in a second page of the same browser, as OBS has it next to its browser dock. Every message that reaches
 * it on the channel is kept in `window.heard`, so a test can see what was sent, not only what is shown.
 */
async function openOverlay(context: BrowserContext, query = ''): Promise<Page> {
  const overlay = await context.newPage();
  await overlay.addInitScript(() => {
    const heard: unknown[] = [];
    (window as unknown as { heard: unknown[] }).heard = heard;
    new BroadcastChannel('dicebuddy-overlay').onmessage = (event) =>
      heard.push(event.data);
  });
  await overlay.goto(`overlay/${query}`);
  await whenReady(overlay);
  return overlay;
}

/** What reached the overlay's page on the channel, but for its own request for the latest roll. */
const heard = (overlay: Page) =>
  overlay.evaluate(() =>
    (window as unknown as { heard: { type?: string }[] }).heard.filter(
      (message) => message.type !== 'request',
    ),
  );

async function roll(page: Page): Promise<string> {
  await page.getByTestId('roll-button').click();
  return (await page.getByTestId('roll-total').textContent()) ?? '';
}

test.describe('stream overlay', () => {
  test('shows each roll of the main window, with its odds and luck', async ({
    page,
    context,
  }) => {
    await enableFeature(page, 'streamOverlay');
    await page.goto('./');
    const overlay = await openOverlay(context, '?layout=centre');
    await expect(overlay.getByTestId('overlay')).toHaveAttribute(
      'data-layout',
      'centre',
    );
    await expect(overlay.getByTestId('overlay-card')).toHaveCount(0);

    const total = await roll(page);
    await expect(overlay.getByTestId('overlay-total')).toHaveText(total);
    await expect(overlay.getByTestId('overlay-heading')).toHaveText('2d6');
    await expect(overlay.getByTestId('overlay-chance')).toHaveText(
      /^Chance \d+(\.\d+)?%$/,
    );
    await expect(overlay.getByTestId('overlay-luck')).toHaveText(
      /^Luckier than \d+% of rolls$/,
    );

    // The next roll replaces it.
    await page.getByTestId('pool-builder-input').fill('3d6');
    const next = await roll(page);
    await expect(overlay.getByTestId('overlay-heading')).toHaveText('3d6');
    await expect(overlay.getByTestId('overlay-total')).toHaveText(next);
    await expectNoViolations(overlay);
  });

  test('has a transparent page and nothing of the app around it', async ({
    page,
    context,
  }) => {
    await enableFeature(page, 'streamOverlay');
    await page.goto('./');
    const overlay = await openOverlay(context);
    await roll(page);
    await expect(overlay.getByTestId('overlay-card')).toBeVisible();
    const backgrounds = await overlay.evaluate(() =>
      [document.documentElement, document.body].map((element) => {
        const style = getComputedStyle(element);
        return [style.backgroundColor, style.backgroundImage];
      }),
    );
    expect(backgrounds).toEqual([
      ['rgba(0, 0, 0, 0)', 'none'],
      ['rgba(0, 0, 0, 0)', 'none'],
    ]);
    await expect(overlay.getByRole('navigation')).toHaveCount(0);
    await expect(overlay.getByRole('banner')).toHaveCount(0);
    await expect(overlay.locator('.ambient')).toHaveCount(0);
    await expect(overlay.getByText('Skip to content')).toHaveCount(0);
  });

  test('never hears a hidden roll before it is uncovered', async ({
    page,
    context,
  }) => {
    await enableFeature(page, ['streamOverlay', 'hiddenRolls']);
    await page.goto('./');
    const waiting = await openOverlay(context);
    const placeholder = await openOverlay(context, '?hidden=placeholder');
    const open = await roll(page);
    await expect(waiting.getByTestId('overlay-total')).toHaveText(open);

    await page.getByTestId('hidden-switch').check();
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('hidden-result')).toBeVisible();
    // Waiting: nothing at all, not even the roll before. Placeholder: a card that says only that there was a roll.
    await expect(waiting.getByTestId('overlay-card')).toHaveCount(0);
    await expect(placeholder.getByTestId('overlay-hidden')).toHaveText(
      'Hidden roll',
    );
    await expect(placeholder.getByTestId('overlay-total')).toHaveCount(0);
    const hiddenMessage = (await heard(waiting)).at(-1) as Record<
      string,
      unknown
    >;
    // The message itself has nothing of the result in it: no total, no faces, no odds.
    expect(hiddenMessage).toMatchObject({
      v: 1,
      type: 'hidden',
      notation: '2d6',
    });
    expect(Object.keys(hiddenMessage).sort()).toEqual([
      'id',
      'notation',
      'type',
      'v',
    ]);

    await page.getByTestId('hidden-result').click();
    const uncovered =
      (await page.getByTestId('roll-total').textContent()) ?? '';
    await expect(waiting.getByTestId('overlay-total')).toHaveText(uncovered);
    await expect(placeholder.getByTestId('overlay-total')).toHaveText(
      uncovered,
    );
  });

  test('a freshly opened overlay asks for the latest roll', async ({
    page,
    context,
  }) => {
    await enableFeature(page, 'streamOverlay');
    await page.goto('./');
    const total = await roll(page);
    const overlay = await openOverlay(context, '?layout=corner');
    await expect(overlay.getByTestId('overlay-total')).toHaveText(total);
  });

  test('highlights a rare roll and ignores what is not a message of the app', async ({
    page,
    context,
  }) => {
    await page.goto('./');
    const overlay = await openOverlay(context, '?layout=lower-third');
    await page.evaluate(() => {
      const channel = new BroadcastChannel('dicebuddy-overlay');
      // Malformed: no luck, a probability out of range, another version.
      channel.postMessage({ v: 1, type: 'roll', id: 'x', notation: '2d6' });
      channel.postMessage({
        v: 1,
        type: 'roll',
        id: 'y',
        notation: '2d6',
        faces: [6, 6],
        result: {
          kind: 'sum',
          total: 12,
          exactly: 2,
          atLeast: 0,
          atMost: 1,
          luck: 1,
        },
      });
      channel.postMessage({ v: 9, type: 'hidden', id: 'z', notation: '2d6' });
      channel.postMessage({
        v: 1,
        type: 'roll',
        id: 'r',
        notation: '2d6',
        player: 'Ana',
        faces: [6, 6],
        result: {
          kind: 'sum',
          total: 12,
          exactly: 1 / 36,
          atLeast: 1 / 36,
          atMost: 1,
          luck: 71 / 72,
        },
      });
      channel.close();
    });
    await expect(overlay.getByTestId('overlay-card')).toHaveCount(1);
    await expect(overlay.getByTestId('overlay-card')).toHaveAttribute(
      'data-rare',
      'high',
    );
    await expect(overlay.getByTestId('overlay-heading')).toHaveText(
      'Ana · 2d6',
    );
    await expect(overlay.getByTestId('overlay-faces')).toHaveText('[6, 6]');
    await expect(overlay.getByTestId('overlay-rare')).toHaveText(
      'Rare! This or more: 1 in 36',
    );
    await expect(overlay.getByTestId('overlay-luck')).toHaveText(
      'Luckier than 99% of rolls',
    );
    await expectNoViolations(overlay);
  });

  test('is switched off by default: the main window sends nothing', async ({
    page,
    context,
  }) => {
    await page.goto('settings/');
    await expect(page.getByTestId('feature-streamOverlay')).not.toBeChecked();
    await expect(page.getByTestId('overlay-settings')).toHaveCount(0);
    await page.goto('./');
    const overlay = await openOverlay(context);
    await roll(page);
    await roll(page);
    // Long enough for a message to cross between two pages of one browser.
    await page.waitForTimeout(500);
    expect(await heard(overlay)).toEqual([]);
    await expect(overlay.getByTestId('overlay-card')).toHaveCount(0);
  });

  test('Settings builds the address, with the layout and the look in it', async ({
    page,
    context,
  }) => {
    await enableFeature(page, 'streamOverlay');
    await page.goto('settings/');
    const url = page.getByTestId('overlay-url');
    await expect(url).toHaveValue(
      /\/overlay\/\?layout=lower-third&hidden=wait&theme=(light|dark)&palette=graphite&accent=indigo$/,
    );
    await page.getByTestId('overlay-layout').getByText('Corner badge').click();
    await page.getByTestId('overlay-placeholder').check();
    await expect(url).toHaveValue(/layout=corner&hidden=placeholder/);
    await expectNoViolations(page);

    const opened = context.waitForEvent('page');
    await page.getByTestId('overlay-open').click();
    const overlay = await opened;
    await whenReady(overlay);
    await expect(overlay.getByTestId('overlay')).toHaveAttribute(
      'data-layout',
      'corner',
    );
    await expect(overlay.locator('html')).toHaveAttribute('data-overlay', '');
    await expect(overlay.locator('html')).toHaveAttribute(
      'data-palette',
      'graphite',
    );
  });

  test('takes the look from its address', async ({ context, page }) => {
    await page.goto('./');
    const overlay = await openOverlay(
      context,
      '?theme=dark&palette=aurora&accent=violet',
    );
    const html = overlay.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(html).toHaveAttribute('data-palette', 'aurora');
    await expect(html).toHaveAttribute('data-accent', 'violet');
  });
});

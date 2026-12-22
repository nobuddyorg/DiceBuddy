import type { Page } from '@playwright/test';

import { LANGUAGES, type Language } from '../src/i18n/languages';
import { WORLD_SKINS } from '../src/appearance/worldSkins';
import { enableFeature, expect, FEATURES, ROUTES, test } from './fixture';

/**
 * Nothing on a page may run into anything else: no text under a button, no two controls on top of each other, no two
 * texts over each other, no page wider than the screen. Checked on a narrow phone (360 px, the most common small
 * Android width) in every language the app speaks, as some words are longer: German "Mindestens" did not fit next to
 * its info button.
 * And in every world skin, whose display faces are wider than the plain one: the Western wordmark pushed the header's
 * last button off the screen. And again in each skin turned all the way up, whose titles are bigger still: Rye's
 * "Langzeitstatistik" made the Stats page wider than a 360 px phone.
 * The viewport is tall, so the fixed bars never cover content and only the layout itself is judged.
 */
const PHONE = { width: 360, height: 2400 };
/** A common large phone: wide enough for the plain wordmark, not for a skin's wide display face beside the buttons. */
const LARGE_PHONE = { width: 412, height: 2400 };

/** Runs in the page: every collision on it, described for the report. */
function collisions(): string[] {
  const found: string[] = [];
  // Shown, and not clipped away for screen readers only (sr-only: a 1 px box, or a padded one, clipped to nothing).
  const visible = (element: Element) => {
    if (
      !element.checkVisibility({
        visibilityProperty: true,
        opacityProperty: true,
      })
    )
      return false;
    for (let at: Element | null = element; at; at = at.parentElement) {
      const box = at.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) return false;
      if (getComputedStyle(at).clipPath === 'inset(50%)') return false;
    }
    return true;
  };
  // The bars stay put while the page scrolls under them: they are judged among themselves, not against the page.
  const layer = (element: Element) => {
    for (let at: Element | null = element; at; at = at.parentElement) {
      const position = getComputedStyle(at).position;
      if (position === 'fixed' || position === 'sticky') return at;
    }
    return null;
  };
  const name = (element: Element) =>
    `<${element.tagName.toLowerCase()} ${
      element.getAttribute('data-testid') ??
      element.getAttribute('aria-label') ??
      (element.textContent ?? '').trim().slice(0, 30)
    }>`;
  // More than a pixel in both directions: touching edges and anti-aliasing are not collisions.
  const overlap = (a: DOMRect, b: DOMRect) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  // Two texts collide when a good part of one lies on the other. Their boxes run from the font's ascent to its descent,
  // above and below the letters, so a big number set tight under its label touches the label's box, not its letters.
  const covers = (a: DOMRect, b: DOMRect) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) >
      0.3 * Math.min(a.width, b.width) &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) >
      0.3 * Math.min(a.height, b.height);
  const solid = (rect: DOMRect) => rect.width > 2 && rect.height > 2;
  // A text's box runs from the font's ascent to its descent, past its line when the line is set tight (a big number with
  // `leading-none`): it is cut to the block it sits in, which is as tall as its lines.
  const block = (element: Element) => {
    let at: Element = element;
    while (getComputedStyle(at).display === 'inline' && at.parentElement)
      at = at.parentElement;
    return at.getBoundingClientRect();
  };
  const within = (rect: DOMRect, bounds: DOMRect) => {
    const top = Math.max(rect.top, bounds.top);
    const bottom = Math.min(rect.bottom, bounds.bottom);
    return new DOMRect(rect.left, top, rect.width, Math.max(0, bottom - top));
  };
  // A link that wraps is two boxes, one per line, not the rectangle around both.
  const boxes = (element: Element) =>
    getComputedStyle(element).display === 'inline'
      ? [...element.getClientRects()]
      : [element.getBoundingClientRect()];

  const controls = [
    ...document.querySelectorAll(
      'a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="switch"], [role="radio"], [role="tab"]',
    ),
  ].filter(
    (element) => visible(element) && solid(element.getBoundingClientRect()),
  );

  const texts: { node: Text; owner: Element; rects: DOMRect[] }[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    const owner = text.parentElement;
    if (!owner || !text.data.trim() || !visible(owner)) continue;
    if (owner.closest('script, style, noscript, svg')) continue;
    const range = document.createRange();
    range.selectNodeContents(text);
    const bounds = block(owner);
    const rects = [...range.getClientRects()]
      .map((rect) => within(rect, bounds))
      .filter(solid);
    if (rects.length > 0) texts.push({ node: text, owner, rects });
  }

  for (const { node, owner, rects } of texts)
    for (const control of controls) {
      if (control.contains(node) || layer(owner) !== layer(control)) continue;
      const parts = boxes(control);
      if (rects.some((rect) => parts.some((box) => overlap(rect, box))))
        found.push(
          `text "${node.data.trim().slice(0, 40)}" in ${name(owner)} runs into ${name(control)}`,
        );
    }

  controls.forEach((a, index) => {
    for (const b of controls.slice(index + 1)) {
      if (a.contains(b) || b.contains(a) || layer(a) !== layer(b)) continue;
      if (boxes(a).some((ra) => boxes(b).some((rb) => overlap(ra, rb))))
        found.push(`${name(a)} and ${name(b)} overlap`);
    }
  });

  texts.forEach((a, index) => {
    for (const b of texts.slice(index + 1)) {
      if (a.owner === b.owner || layer(a.owner) !== layer(b.owner)) continue;
      if (a.rects.some((ra) => b.rects.some((rb) => covers(ra, rb))))
        found.push(
          `text "${a.node.data.trim().slice(0, 30)}" and "${b.node.data.trim().slice(0, 30)}" overlap`,
        );
    }
  });

  const wide = document.documentElement.scrollWidth - window.innerWidth;
  if (wide > 0) found.push(`the page is ${wide}px wider than the screen`);
  return found;
}

/** Each page's collisions, all gathered before the test judges them, so one run reports every page. */
async function collisionsOn(page: Page, where: string): Promise<string[]> {
  await page.waitForLoadState('networkidle');
  return (await page.evaluate(collisions)).map((found) => `${where}: ${found}`);
}

/** Every page, with every extra on and a roll on the Roll page, checked in `lang`. */
async function collisionsEverywhere(
  page: Page,
  lang: Language,
  skin?: string,
  viewport = PHONE,
  extreme = false,
): Promise<string[]> {
  await page.setViewportSize(viewport);
  await page.addInitScript((chosen) => {
    localStorage.setItem('lang', chosen);
  }, lang);
  // Every extra on, so every part of every page is there to be judged.
  await enableFeature(page, FEATURES);
  if (skin) {
    await page.goto('settings/');
    await page.getByTestId(`skin-${skin}`).click();
    await expect(page.locator('html')).toHaveAttribute('data-skin', skin);
    // Stored where the head script reads it, so every page below opens in the skin.
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('appearance') ?? ''))
      .toContain(`"skin":"${skin}"`);
    if (extreme) {
      await page.getByTestId('setting-extreme').check();
      await expect(page.locator('html')).toHaveAttribute('data-extreme', '');
      await expect
        .poll(() =>
          page.evaluate(() => localStorage.getItem('appearance') ?? ''),
        )
        .toContain('"extreme":true');
    }
  }

  // A roll with several kinds of dice: the result card, its groups and its odds figures.
  await page.goto('./');
  await page.getByTestId('pool-builder-input').fill('2d6+1d20');
  await page.getByTestId('roll-button').click();
  await expect(page.getByTestId('roll-total')).toBeVisible();
  // The skin's faces are in before anything is measured: a late font changes every width.
  await page.evaluate(() => document.fonts.ready);
  const found = await collisionsOn(page, 'roll result');

  // The dice forge is a tab of its own, full of buttons and words of every length.
  for (const route of [...ROUTES, 'dice/#forge']) {
    await page.goto(route);
    await page.evaluate(() => document.fonts.ready);
    found.push(...(await collisionsOn(page, `/${route}`)));
  }
  return found;
}

const inEnglish = new Intl.DisplayNames(['en'], { type: 'language' });

for (const lang of LANGUAGES) {
  test(`nothing runs into anything on a narrow phone, in ${inEnglish.of(lang)}`, async ({
    page,
  }) => {
    test.slow();
    expect(await collisionsEverywhere(page, lang)).toEqual([]);
  });
}

test('the open language menu fits a narrow phone and covers nothing in the header', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await page.goto('./');
  await page.getByTestId('language-toggle').click();
  const menu = page.getByTestId('language-menu');
  await expect(menu).toBeVisible();
  const box = (await menu.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
  expect(await collisionsOn(page, 'language menu')).toEqual([]);
});

// One test per skin, phone and level, in German, the longer language: each walks every page.
for (const skin of WORLD_SKINS)
  for (const [phone, viewport] of [
    ['narrow', PHONE],
    ['large', LARGE_PHONE],
  ] as const)
    for (const extreme of [false, true])
      test(`nothing runs into anything on a ${phone} phone, in the ${skin.id} skin${extreme ? ' all the way up' : ''}`, async ({
        page,
      }) => {
        test.slow();
        expect(
          await collisionsEverywhere(page, 'de', skin.id, viewport, extreme),
        ).toEqual([]);
      });

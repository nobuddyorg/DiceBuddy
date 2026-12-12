import en from '../src/i18n/en.json';
import { LANGUAGES } from '../src/i18n/languages';
import type { TranslationTree } from '../src/i18n/translate';
import { enableFeature, expect, FEATURES, ROUTES, test } from './fixture';

/**
 * What a string the code asks for looks like on screen when something is missing: the key itself (a key the
 * dictionaries lack, often one put together at run time, `storage.${problem}`) or a `{placeholder}` no value filled.
 * The dictionaries are checked for completeness by themselves (dictionaries.test.ts); this looks at what each page
 * actually shows, in every language.
 */
function keysOf(tree: TranslationTree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [`${prefix}${key}`]
      : keysOf(value, `${prefix}${key}.`),
  );
}

function valuesOf(tree: TranslationTree): string[] {
  return Object.values(tree).flatMap((value) =>
    typeof value === 'string' ? [value] : valuesOf(value),
  );
}

const KEYS = keysOf(en);
const PLACEHOLDERS = [
  ...new Set(
    valuesOf(en).flatMap((text) =>
      [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[0]),
    ),
  ),
];

/** Runs in the page: every text, label and title that is a key or holds an unfilled placeholder. */
function leftovers({
  keys,
  placeholders,
}: {
  keys: string[];
  placeholders: string[];
}): string[] {
  const keySet = new Set(keys);
  const texts: string[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    if (!node.parentElement?.closest('script, style'))
      texts.push(node.textContent ?? '');
  for (const element of document.querySelectorAll(
    '[aria-label], [title], [placeholder], [alt]',
  ))
    for (const name of ['aria-label', 'title', 'placeholder', 'alt'])
      texts.push(element.getAttribute(name) ?? '');
  texts.push(document.title);
  return texts
    .map((text) => text.trim())
    .filter(
      (text) =>
        keySet.has(text) ||
        placeholders.some((placeholder) => text.includes(placeholder)),
    );
}

const inEnglish = new Intl.DisplayNames(['en'], { type: 'language' });

for (const lang of LANGUAGES)
  test(`every page shows only finished strings in ${inEnglish.of(lang)}`, async ({
    page,
  }) => {
    test.slow();
    await page.addInitScript(
      (chosen) => localStorage.setItem('lang', chosen),
      lang,
    );
    await enableFeature(page, FEATURES);
    // A roll of several kinds of dice, so the result, its odds and the session's figures are there to read.
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('2d6+1d20');
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
    const found: string[] = [];
    const look = async (where: string) => {
      const texts = await page.evaluate(leftovers, {
        keys: KEYS,
        placeholders: PLACEHOLDERS,
      });
      found.push(...texts.map((text) => `${where}: "${text}"`));
    };
    await look('roll result');
    for (const route of ROUTES) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      await look(`/${route}`);
    }
    expect(found).toEqual([]);
  });

test('a page opens straight in the reader’s language, whose dictionary comes after the page', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('lang', 'de');
    // What the page shows the moment the opening (lib/boot.ts) takes the cover off. Watched from the document itself:
    // this runs before there is an <html> element.
    new MutationObserver(() => {
      const state = window as unknown as { firstShown?: string };
      const root = document.documentElement;
      if (state.firstShown === undefined && !root.hasAttribute('data-booting'))
        state.firstShown = [...document.querySelectorAll('header, main, nav')]
          .map((element) => element.textContent)
          .join(' ');
    }).observe(document, {
      attributes: true,
      subtree: true,
      attributeFilter: ['data-booting'],
    });
  });
  // The German dictionary comes late, long after the saved data is in.
  await page.route('**/_next/static/chunks/*.js', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (body.includes('Würfeln'))
      await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fulfill({ response, body });
  });
  await page.goto('./calculator/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  const firstShown = await page.evaluate(
    () => (window as unknown as { firstShown?: string }).firstShown,
  );
  expect(firstShown).toContain('Rechner');
  expect(firstShown).not.toContain('Calculator');
});

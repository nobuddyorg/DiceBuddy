import en from './en.json';
import type { TranslationTree } from './translate';

/** One language the app speaks: its code, its name in itself, and how to get every string of the app in it. */
export interface LanguageEntry {
  /** The ISO 639-1 code, lowercase, as a browser's language starts ("fr" of "fr-CA"); also the dictionary's file name. */
  readonly code: string;
  /** The language's name in the language itself ("Français", not "French"), as the pickers show it. */
  readonly name: string;
  /** The dictionary, as a chunk of its own: a page carries only the languages it speaks (English, which it is built in, and the reader's). */
  readonly load: () => Promise<{ readonly default: TranslationTree }>;
}

/**
 * The languages DiceBuddy speaks, in the order the pickers list them.
 *
 * Adding one (French, say):
 * 1. Copy en.json to fr.json, next to this file, and translate every string. Keep each `{placeholder}` as it is.
 *    Where en.json has `key` and `key_one`, give the forms the language counts in: `key` is CLDR's "other", and every
 *    other category the language has gets `key_zero`, `key_one`, `key_two`, `key_few` or `key_many` (Polish: `_one`,
 *    `_few`, `_many`; French: `_one`, `_many`). plural.ts says which; dictionaries.test.ts lists any that are missing.
 * 2. Add `{ code: 'fr', name: 'Français', load: () => import('./fr.json') }` below.
 * 3. Run `npx vitest run src/i18n`: it names every missing, extra or mismatched string.
 *
 * Nothing else changes: the header and Settings pickers, the command palette, the pre-paint script in the page head
 * (languageInitScript) and the layout end-to-end test all read this list. Each dictionary is a chunk of the app's own
 * bundle, precached by the service worker like the rest: nothing leaves the device.
 */
export const LANGUAGE_REGISTRY = [
  { code: 'en', name: 'English', load: () => Promise.resolve({ default: en }) },
  // Each import() written out in full: the bundler needs the literal path to split the chunk.
  { code: 'de', name: 'Deutsch', load: () => import('./de.json') },
  { code: 'es', name: 'Español', load: () => import('./es.json') },
  { code: 'fr', name: 'Français', load: () => import('./fr.json') },
  { code: 'it', name: 'Italiano', load: () => import('./it.json') },
  { code: 'nl', name: 'Nederlands', load: () => import('./nl.json') },
  { code: 'pl', name: 'Polski', load: () => import('./pl.json') },
] as const satisfies readonly LanguageEntry[];

export type Language = (typeof LANGUAGE_REGISTRY)[number]['code'];

/** The codes, in the order the pickers list them. */
export const LANGUAGES: readonly Language[] = LANGUAGE_REGISTRY.map(
  (entry) => entry.code,
);

/** What the app speaks when neither a stored choice nor the browser names a language it has. */
export const DEFAULT_LANGUAGE: Language = 'en';

/** Where the chosen language is kept, for the provider and the head script alike. */
export const LANGUAGE_STORAGE_KEY = 'lang';

export function isLanguage(value: unknown): value is Language {
  return (LANGUAGES as readonly unknown[]).includes(value);
}

/** The language part of a locale tag, in lowercase: "de" of "de-CH", "DE_at" or "de". */
export function baseLanguage(locale: string): string {
  return locale.toLowerCase().split(/[-_]/)[0];
}

/** What the browser prefers, most wanted first: `navigator.languages`, or the one `navigator.language` where that is empty. */
export function browserLocales(navigator: {
  readonly languages?: readonly string[];
  readonly language?: string;
}): readonly string[] {
  return navigator.languages?.length
    ? navigator.languages
    : [navigator.language ?? ''];
}

/**
 * A stored choice, else the first browser language the app has (a Swiss browser asking for French, then German,
 * gets German until French is here), else English. `languageInitScript` decides the same way before the first paint.
 */
export function pickLanguage(
  stored: string | null,
  locales: readonly string[],
): Language {
  if (isLanguage(stored)) return stored;
  return (
    locales.map(baseLanguage).find((base) => isLanguage(base)) ??
    DEFAULT_LANGUAGE
  );
}

/** The first browser locale in `language` (de-CH keeps 1'000), else the bare language. */
export function formattingLocale(
  language: Language,
  locales: readonly string[],
): string {
  return (
    locales.find((locale) => baseLanguage(locale) === language) ?? language
  );
}

function entryFor(language: Language) {
  return LANGUAGE_REGISTRY.find((entry) => entry.code === language)!;
}

/** The dictionaries at hand: English from the start, every other once loadDictionary has fetched it. */
const loaded = new Map<Language, TranslationTree>([[DEFAULT_LANGUAGE, en]]);

/** Every string of the app in `language`, if its dictionary is at hand (English always is); else undefined. */
export function dictionaryFor(language: Language): TranslationTree | undefined {
  return loaded.get(language);
}

/**
 * Fetches `language`'s dictionary, once, and keeps it at hand for dictionaryFor. A failed fetch (offline before the
 * app was cached) is not kept: the next call tries again.
 */
export async function loadDictionary(
  language: Language,
): Promise<TranslationTree> {
  const known = loaded.get(language);
  if (known) return known;
  const { default: dictionary } = await entryFor(language).load();
  loaded.set(language, dictionary);
  return dictionary;
}

/** The language's name in itself: "Deutsch" whatever language the app is in. */
export function nativeName(language: Language): string {
  return entryFor(language).name;
}

/**
 * The blocking head script that sets `<html lang>` before the first paint, so a screen reader and the browser's
 * hyphenation use the right language from the start. pickLanguage in plain ES5, its list written in from the registry
 * so the two cannot drift; storage that throws leaves the browser deciding, as in the provider.
 */
export function languageInitScript(): string {
  return [
    '(function(){try{',
    `var L=${JSON.stringify(LANGUAGES)},s=null;`,
    `try{s=localStorage.getItem(${JSON.stringify(LANGUAGE_STORAGE_KEY)});}catch(e){}`,
    'var n=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language||""];',
    'var l=L.indexOf(s)>=0?s:"";',
    'for(var i=0;!l&&i<n.length;i++){var b=String(n[i]).toLowerCase().split(/[-_]/)[0];if(L.indexOf(b)>=0)l=b;}',
    `document.documentElement.lang=l||${JSON.stringify(DEFAULT_LANGUAGE)};`,
    '}catch(e){}})();',
  ].join('');
}

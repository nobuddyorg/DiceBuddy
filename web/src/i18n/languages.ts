import de from './de.json';
import en from './en.json';
import es from './es.json';
import fr from './fr.json';
import italian from './it.json';
import nl from './nl.json';
import pl from './pl.json';
import type { TranslationTree } from './translate';

/** One language the app speaks: its code, its name in itself, and every string of the app in it. */
export interface LanguageEntry {
  /** The ISO 639-1 code, lowercase, as a browser's language starts ("fr" of "fr-CA"); also the dictionary's file name. */
  readonly code: string;
  /** The language's name in the language itself ("Français", not "French"), as the pickers show it. */
  readonly name: string;
  readonly dictionary: TranslationTree;
}

/**
 * The languages DiceBuddy speaks, in the order the pickers list them.
 *
 * Adding one (French, say):
 * 1. Copy en.json to fr.json, next to this file, and translate every string. Keep each `{placeholder}` as it is.
 *    Where en.json has `key` and `key_one`, give the forms the language counts in: `key` is CLDR's "other", and every
 *    other category the language has gets `key_zero`, `key_one`, `key_two`, `key_few` or `key_many` (Polish: `_one`,
 *    `_few`, `_many`; French: `_one`, `_many`). plural.ts says which; dictionaries.test.ts lists any that are missing.
 * 2. Import it here and add `{ code: 'fr', name: 'Français', dictionary: fr }` below.
 * 3. Run `npx vitest run src/i18n`: it names every missing, extra or mismatched string.
 *
 * Nothing else changes: the header and Settings pickers, the command palette, the pre-paint script in the page head
 * (languageInitScript) and the layout end-to-end test all read this list. Dictionaries are bundled, never fetched:
 * nothing leaves the device.
 */
export const LANGUAGE_REGISTRY = [
  { code: 'en', name: 'English', dictionary: en },
  { code: 'de', name: 'Deutsch', dictionary: de },
  { code: 'es', name: 'Español', dictionary: es },
  { code: 'fr', name: 'Français', dictionary: fr },
  { code: 'it', name: 'Italiano', dictionary: italian },
  { code: 'nl', name: 'Nederlands', dictionary: nl },
  { code: 'pl', name: 'Polski', dictionary: pl },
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

/** Every string of the app in `language`. */
export function dictionaryFor(language: Language): TranslationTree {
  return entryFor(language).dictionary;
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

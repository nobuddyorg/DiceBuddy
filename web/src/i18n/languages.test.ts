import { runInNewContext } from 'node:vm';

import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';

import de from './de.json';
import en from './en.json';
import {
  baseLanguage,
  browserLocales,
  DEFAULT_LANGUAGE,
  dictionaryFor,
  formattingLocale,
  isLanguage,
  LANGUAGE_REGISTRY,
  LANGUAGE_STORAGE_KEY,
  LANGUAGES,
  languageInitScript,
  loadDictionary,
  nativeName,
  pickLanguage,
} from './languages';

describe('the registry', () => {
  it('lists its languages, English first', () => {
    expect(LANGUAGES).toEqual(['en', 'de', 'es', 'fr', 'it', 'nl', 'pl']);
    expect(DEFAULT_LANGUAGE).toBe('en');
    expect(LANGUAGE_STORAGE_KEY).toBe('lang');
  });

  it('names each language in itself', () => {
    expect(nativeName('en')).toBe('English');
    expect(nativeName('de')).toBe('Deutsch');
    for (const entry of LANGUAGE_REGISTRY)
      expect(nativeName(entry.code)).toBe(entry.name);
  });

  it('has English at hand from the start, and fetches every other dictionary once, when it is first asked for', async () => {
    expect(dictionaryFor('en')).toBe(en);
    expect(dictionaryFor('de')).toBeUndefined();
    expect(await loadDictionary('en')).toBe(en);
    const german = await loadDictionary('de');
    expect(german).toEqual(de);
    expect(dictionaryFor('de')).toBe(german);
    const fetch = vi.spyOn(LANGUAGE_REGISTRY[1], 'load');
    expect(await loadDictionary('de')).toBe(german);
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockRestore();
    for (const entry of LANGUAGE_REGISTRY) {
      const dictionary = await loadDictionary(entry.code);
      expect(dictionary).toEqual((await entry.load()).default);
      expect(dictionaryFor(entry.code)).toBe(dictionary);
    }
  });

  it('knows only its own codes', () => {
    expect(isLanguage('en')).toBe(true);
    expect(isLanguage('de')).toBe(true);
    for (const other of ['sv', 'EN', 'de-DE', '', null, undefined, 1])
      expect(isLanguage(other)).toBe(false);
  });
});

describe('baseLanguage', () => {
  it('is the lowercase language part of a tag, however it is written', () => {
    expect(baseLanguage('de-CH')).toBe('de');
    expect(baseLanguage('DE_at')).toBe('de');
    expect(baseLanguage('en')).toBe('en');
    expect(baseLanguage('zh-Hant-TW')).toBe('zh');
    expect(baseLanguage('')).toBe('');
  });
});

describe('browserLocales', () => {
  it('is navigator.languages, or navigator.language where that list is empty or missing', () => {
    expect(
      browserLocales({ languages: ['fr-FR', 'de'], language: 'x' }),
    ).toEqual(['fr-FR', 'de']);
    expect(browserLocales({ languages: [], language: 'de-AT' })).toEqual([
      'de-AT',
    ]);
    expect(browserLocales({ language: 'de-AT' })).toEqual(['de-AT']);
    expect(browserLocales({})).toEqual(['']);
  });
});

describe('pickLanguage', () => {
  it('keeps a stored choice the app has', () => {
    expect(pickLanguage('de', ['en-US'])).toBe('de');
    expect(pickLanguage('en', ['de-DE'])).toBe('en');
  });

  it('else takes the first browser language the app has', () => {
    expect(pickLanguage(null, ['sv-CH', 'de-CH', 'en'])).toBe('de');
    expect(pickLanguage('sv', ['sv', 'en-GB', 'de'])).toBe('en');
    expect(pickLanguage(null, ['DE_de'])).toBe('de');
  });

  it('else speaks English', () => {
    expect(pickLanguage(null, [])).toBe('en');
    expect(pickLanguage('xx', ['sv', 'pt-BR'])).toBe('en');
  });
});

describe('formattingLocale', () => {
  it('is the first browser locale in the language, else the bare language', () => {
    expect(formattingLocale('de', ['en-US', 'de-CH', 'de-DE'])).toBe('de-CH');
    expect(formattingLocale('de', ['de_AT'])).toBe('de_AT');
    expect(formattingLocale('en', ['de-CH'])).toBe('en');
  });
});

/** Runs the head script against a stand-in page; the `lang` it leaves on <html>. */
function runInitScript(
  stored: string | null,
  navigator: { languages?: readonly string[]; language?: string },
  storage: 'ok' | 'throws' = 'ok',
): string {
  const documentElement = { lang: 'unset' };
  runInNewContext(languageInitScript(), {
    document: { documentElement },
    navigator,
    localStorage: {
      getItem: (key: string) => {
        if (storage === 'throws') throw new Error('blocked');
        return key === LANGUAGE_STORAGE_KEY ? stored : null;
      },
    },
  });
  return documentElement.lang;
}

describe('languageInitScript', () => {
  it('opens in the stored language', () => {
    expect(runInitScript('de', { languages: ['en-US'] })).toBe('de');
  });

  it('else in the first browser language the app has', () => {
    expect(runInitScript(null, { languages: ['sv-CH', 'de-CH'] })).toBe('de');
    expect(runInitScript('sv', { languages: ['DE_ch'] })).toBe('de');
    expect(runInitScript(null, { languages: [], language: 'de-AT' })).toBe(
      'de',
    );
    expect(runInitScript(null, { language: 'de' })).toBe('de');
  });

  it('else in English', () => {
    expect(runInitScript(null, {})).toBe('en');
    expect(runInitScript(null, { languages: ['sv', 'pt'] })).toBe('en');
  });

  it('lets the browser decide when storage throws', () => {
    expect(runInitScript('en', { languages: ['de'] }, 'throws')).toBe('de');
  });

  it('decides as pickLanguage does, for any storage and browser', () => {
    const tag = fc.oneof(
      fc.constantFrom(...LANGUAGES, 'sv', 'fi', 'xx', ''),
      fc
        .tuple(
          fc.constantFrom(...LANGUAGES, 'sv', 'pt'),
          fc.constantFrom('-', '_'),
          fc.constantFrom('CH', 'at', 'US', 'Hant-TW'),
        )
        .map((parts) => parts.join('')),
      fc.string(),
    );
    const upper = fc
      .tuple(tag, fc.boolean())
      .map(([text, up]) => (up ? text.toUpperCase() : text));
    fc.assert(
      fc.property(
        fc.option(upper, { nil: null }),
        fc.record(
          { languages: fc.array(upper, { maxLength: 4 }), language: upper },
          { requiredKeys: [] },
        ),
        (stored, navigator) => {
          expect(runInitScript(stored, navigator)).toBe(
            pickLanguage(stored, browserLocales(navigator)),
          );
        },
      ),
    );
  });
});

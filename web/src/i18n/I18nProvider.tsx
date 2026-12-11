'use client';
import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';

import type en from './en.json';
import {
  browserLocales,
  DEFAULT_LANGUAGE,
  dictionaryFor,
  formattingLocale,
  LANGUAGE_STORAGE_KEY,
  pickLanguage,
  type Language,
} from './languages';
import { translate, translateCount, type TranslationValues } from './translate';

export type { TranslationValues } from './translate';

type FlattenKeys<T, Prefix extends string = ''> = T extends string
  ? Prefix
  : {
      [K in keyof T & string]: FlattenKeys<
        T[K],
        `${Prefix}${Prefix extends '' ? '' : '.'}${K}`
      >;
    }[keyof T & string];

/** Every key of en.json; every registered dictionary holds the same ones (dictionaries.test.ts). */
export type TranslationKey = FlattenKeys<typeof en>;

/** Fills each `{name}` placeholder the template holds from `values`, numbers in the formatting locale. */
type Translate = (key: TranslationKey, values?: TranslationValues) => string;

/**
 * The form of `baseKey` that `count` takes in the app language (`_one`, `_few`, … by its plural rule, plural.ts),
 * `{count}` and any other `values` filled in.
 */
export type TranslateCount = (
  baseKey: TranslationKey,
  count: number,
  values?: TranslationValues,
) => string;

type I18nContextType = {
  language: Language;
  /** What numbers are formatted in: the app language, in the browser's own regional form of it when it has one. */
  locale: string;
  setLanguage: (language: Language) => void;
  t: Translate;
  tCount: TranslateCount;
};

export const I18nContext = createContext<I18nContextType | undefined>(
  undefined,
);

/** The language the page should open in; storage that throws leaves the browser language deciding. */
function detectLanguage(): Language {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
  } catch {
    // localStorage can throw (private browsing); the browser language still decides.
  }
  return pickLanguage(stored, browserLocales(navigator));
}

// localStorage fires `storage` only in other tabs, so a same-tab change needs its own event.
const LANGUAGE_CHANGE_EVENT = 'dicebuddy:lang';

function subscribeLanguage(onChange: () => void) {
  window.addEventListener(LANGUAGE_CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(LANGUAGE_CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

function storeLanguage(next: Language) {
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
  } catch {
    // Site data blocked: the choice cannot be stored, so the language stays as detected.
  }
  window.dispatchEvent(new Event(LANGUAGE_CHANGE_EVENT));
}

export const I18nProvider = ({ children }: { children: React.ReactNode }) => {
  // Read as an external store: hydration sees the prerendered default, the client re-renders with the detected language.
  const language = useSyncExternalStore<Language>(
    subscribeLanguage,
    detectLanguage,
    () => DEFAULT_LANGUAGE,
  );
  // t reads language through this ref so its identity survives a language change.
  const languageRef = useRef(language);
  // eslint-disable-next-line react-hooks/refs -- written during render so t never reads a stale language in this render
  languageRef.current = language;

  // Prerendered markup holds no number past 999, so the build machine's navigator cannot cause a hydration mismatch.
  const locale = useMemo(
    () => formattingLocale(language, browserLocales(navigator)),
    [language],
  );
  // Built once per language: t runs on every render, and building a format costs more than using one.
  const formats = useMemo(
    () => ({
      numbers: new Intl.NumberFormat(locale),
      plurals: new Intl.PluralRules(language),
    }),
    [locale, language],
  );
  const formatsRef = useRef(formats);
  // eslint-disable-next-line react-hooks/refs -- written during render, as languageRef, so t formats numbers for this render's language
  formatsRef.current = formats;

  const t = useCallback(
    (key: TranslationKey, values: TranslationValues = {}) =>
      translate(
        dictionaryFor(languageRef.current),
        key,
        values,
        formatsRef.current.numbers,
      ),
    [],
  );

  // Keeps <html lang> and the meta description with the language, or screen readers use the wrong phonetics.
  useEffect(() => {
    document.documentElement.lang = language;
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute('content', t('app.description'));
  }, [language, t]);

  const tCount = useCallback(
    (baseKey: TranslationKey, count: number, values: TranslationValues = {}) =>
      translateCount(
        dictionaryFor(languageRef.current),
        baseKey,
        count,
        values,
        formatsRef.current.numbers,
        formatsRef.current.plurals,
      ),
    [],
  );

  const value = useMemo(
    () => ({ language, locale, setLanguage: storeLanguage, t, tCount }),
    [language, locale, t, tCount],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

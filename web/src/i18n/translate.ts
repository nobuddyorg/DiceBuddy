import { pluralKeyFor } from './plural';

/** A dictionary: strings, grouped in objects as deep as it likes (en.json). */
export type TranslationTree = {
  readonly [key: string]: string | TranslationTree;
};

export type TranslationValues = Record<string, string | number>;

/** The string at the dot-separated `key`, or undefined on any miss (unknown segment, or a sub-object). */
export function resolveTranslationKey(
  dictionary: TranslationTree,
  key: string,
): string | undefined {
  const value = key
    .split('.')
    .reduce<TranslationTree | string | undefined>(
      (current, segment) =>
        typeof current === 'object' && Object.hasOwn(current, segment)
          ? current[segment]
          : undefined,
      dictionary,
    );
  return typeof value === 'string' ? value : undefined;
}

/** `template` with each `{name}` it has a value for filled in; user text lands verbatim, `$` sequences included. */
export function interpolate(
  template: string,
  values: TranslationValues,
): string {
  // A replacer function, never a replacement string: "$&" or "$'" in a file name must land as-is.
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : placeholder,
  );
}

/** Each number in the format's digit grouping (1.000 in German, 1,000 in English); text as given. */
export function formatNumbers(
  values: TranslationValues,
  numberFormat: Intl.NumberFormat,
): TranslationValues {
  return Object.fromEntries(
    Object.entries(values).map(([name, value]) => [
      name,
      typeof value === 'number' ? numberFormat.format(value) : value,
    ]),
  );
}

/** The string at `key` with its placeholders filled, numbers in `numberFormat`; the key itself where there is none. */
export function translate(
  dictionary: TranslationTree,
  key: string,
  values: TranslationValues,
  numberFormat: Intl.NumberFormat,
): string {
  return interpolate(
    resolveTranslationKey(dictionary, key) ?? key,
    formatNumbers(values, numberFormat),
  );
}

/**
 * The form of `baseKey` that `count` takes in the language of `rules` (plural.ts), `{count}` and the other
 * placeholders filled; the base key's form where the dictionary has no variant for the count's category.
 */
export function translateCount(
  dictionary: TranslationTree,
  baseKey: string,
  count: number,
  values: TranslationValues,
  numberFormat: Intl.NumberFormat,
  rules: Intl.PluralRules,
): string {
  const key = pluralKeyFor(
    baseKey,
    count,
    rules,
    (variant) => resolveTranslationKey(dictionary, variant) !== undefined,
  );
  return translate(dictionary, key, { ...values, count }, numberFormat);
}

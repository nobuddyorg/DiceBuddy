/**
 * How a dictionary spells a string that depends on a count. The base key holds CLDR's "other" form; each other
 * category the language has gets a key of its own with the category as a suffix:
 *
 *   "count_one": "{count} result",   "count": "{count} results"                    (English: one, other)
 *   "count_one": "{count} wynik", "count_few": "{count} wyniki", "count_many": "{count} wyników", "count": "{count} wyniku"
 *                                                                                  (Polish: one, few, many, other)
 *
 * Which category a count falls in is the language's own rule, from `Intl.PluralRules`; a missing variant falls back to
 * the base key.
 */

export type PluralCategory = Intl.LDMLPluralRule;

/** Every CLDR plural category, in CLDR's order. */
export const PLURAL_CATEGORIES: readonly PluralCategory[] = [
  'zero',
  'one',
  'two',
  'few',
  'many',
  'other',
];

/** The key a category's form is kept under: `count_few` for few, the base key itself for other. */
export function pluralKey(baseKey: string, category: PluralCategory): string {
  return category === 'other' ? baseKey : `${baseKey}_${category}`;
}

/** The key to read for `count`: its category's form where the dictionary `has` it, else the base key. */
export function pluralKeyFor(
  baseKey: string,
  count: number,
  rules: Intl.PluralRules,
  has: (key: string) => boolean,
): string {
  const key = pluralKey(baseKey, rules.select(count));
  return has(key) ? key : baseKey;
}

/**
 * The forms a language's counted strings need besides the base key, in CLDR's order: one for English, one, few and
 * many for Polish.
 */
export function pluralVariants(language: string): PluralCategory[] {
  const categories = new Intl.PluralRules(language).resolvedOptions()
    .pluralCategories;
  return PLURAL_CATEGORIES.filter(
    (category) => category !== 'other' && categories.includes(category),
  );
}

/** A variant key's base and category (`count_few` is count's few form), or undefined for any other key. */
export function splitPluralKey(
  key: string,
): { base: string; category: PluralCategory } | undefined {
  const match = /^(.+)_(zero|one|two|few|many)$/.exec(key);
  return match
    ? { base: match[1], category: match[2] as PluralCategory }
    : undefined;
}

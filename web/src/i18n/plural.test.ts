import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  PLURAL_CATEGORIES,
  pluralKey,
  pluralKeyFor,
  pluralVariants,
  splitPluralKey,
  type PluralCategory,
} from './plural';

const category = fc.constantFrom(...PLURAL_CATEGORIES);
const baseKey = fc.stringMatching(/^[a-z][a-zA-Z.]{0,20}$/);

describe('pluralKey', () => {
  it('keeps the "other" form under the base key and each other form under a suffix', () => {
    expect(pluralKey('palette.count', 'other')).toBe('palette.count');
    expect(pluralKey('palette.count', 'one')).toBe('palette.count_one');
    expect(pluralKey('palette.count', 'few')).toBe('palette.count_few');
    expect(pluralKey('palette.count', 'many')).toBe('palette.count_many');
    expect(pluralKey('n', 'zero')).toBe('n_zero');
    expect(pluralKey('n', 'two')).toBe('n_two');
  });

  it('is undone by splitPluralKey', () => {
    fc.assert(
      fc.property(baseKey, category, (base, form) => {
        const key = pluralKey(base, form);
        expect(splitPluralKey(key)).toEqual(
          form === 'other' ? undefined : { base, category: form },
        );
      }),
    );
  });
});

describe('splitPluralKey', () => {
  it('knows only the CLDR categories, and only as a whole suffix', () => {
    expect(splitPluralKey('palette.count')).toBeUndefined();
    expect(splitPluralKey('palette.count_other')).toBeUndefined();
    expect(splitPluralKey('palette.count_once')).toBeUndefined();
    expect(splitPluralKey('palette.count_ones')).toBeUndefined();
    expect(splitPluralKey('palette.count_xone')).toBeUndefined();
    expect(splitPluralKey('_one')).toBeUndefined();
    expect(splitPluralKey('a_few_many')).toEqual({
      base: 'a_few',
      category: 'many',
    });
    expect(splitPluralKey('a\nb_one')).toBeUndefined();
  });
});

/** A stand-in for Intl.PluralRules that puts every count in `form`. */
const always = (form: PluralCategory) =>
  ({ select: () => form }) as unknown as Intl.PluralRules;

describe('pluralKeyFor', () => {
  const polish = new Intl.PluralRules('pl');
  const all = new Set(['n', 'n_one', 'n_few', 'n_many']);
  const has = (key: string) => all.has(key);

  it('reads Polish counts in their own forms', () => {
    expect(pluralKeyFor('n', 1, polish, has)).toBe('n_one');
    expect(pluralKeyFor('n', 2, polish, has)).toBe('n_few');
    expect(pluralKeyFor('n', 4, polish, has)).toBe('n_few');
    expect(pluralKeyFor('n', 5, polish, has)).toBe('n_many');
    expect(pluralKeyFor('n', 12, polish, has)).toBe('n_many');
    expect(pluralKeyFor('n', 22, polish, has)).toBe('n_few');
    expect(pluralKeyFor('n', 1.5, polish, has)).toBe('n');
  });

  it('falls back to the base key where the form is missing', () => {
    expect(pluralKeyFor('n', 2, polish, (key) => key === 'n')).toBe('n');
    fc.assert(
      fc.property(baseKey, category, fc.integer(), (base, form, count) => {
        expect(pluralKeyFor(base, count, always(form), () => false)).toBe(base);
      }),
    );
  });

  it('reads "other" from the base key, even where a key spelt `_other` exists', () => {
    expect(pluralKeyFor('n', 3, always('other'), () => true)).toBe('n');
  });

  it('asks the dictionary for the form the count takes', () => {
    fc.assert(
      fc.property(baseKey, category, fc.integer(), (base, form, count) => {
        const asked: string[] = [];
        const chosen = pluralKeyFor(base, count, always(form), (key) => {
          asked.push(key);
          return true;
        });
        expect(chosen).toBe(pluralKey(base, form));
        expect(asked).toEqual([pluralKey(base, form)]);
      }),
    );
  });
});

describe('pluralVariants', () => {
  it('names the forms besides "other" each language counts in', () => {
    expect(pluralVariants('en')).toEqual(['one']);
    expect(pluralVariants('de')).toEqual(['one']);
    expect(pluralVariants('pl')).toEqual(['one', 'few', 'many']);
    expect(pluralVariants('ja')).toEqual([]);
    expect(pluralVariants('ar')).toEqual(['zero', 'one', 'two', 'few', 'many']);
  });
});

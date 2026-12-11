import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  formatNumbers,
  interpolate,
  resolveTranslationKey,
  translate,
  translateCount,
  type TranslationTree,
} from './translate';

const dictionary: TranslationTree = {
  top: 'Top',
  group: {
    name: 'Hello {name}',
    deeper: { leaf: 'Leaf' },
  },
};

describe('resolveTranslationKey', () => {
  it('follows the dots down to a string', () => {
    expect(resolveTranslationKey(dictionary, 'top')).toBe('Top');
    expect(resolveTranslationKey(dictionary, 'group.name')).toBe(
      'Hello {name}',
    );
    expect(resolveTranslationKey(dictionary, 'group.deeper.leaf')).toBe('Leaf');
  });

  it('misses on an unknown segment, a group, or a step past a string', () => {
    expect(resolveTranslationKey(dictionary, 'nope')).toBeUndefined();
    expect(resolveTranslationKey(dictionary, 'nope.leaf')).toBeUndefined();
    expect(resolveTranslationKey(dictionary, 'group.nope')).toBeUndefined();
    expect(resolveTranslationKey(dictionary, 'group')).toBeUndefined();
    expect(resolveTranslationKey(dictionary, 'group.deeper')).toBeUndefined();
    expect(resolveTranslationKey(dictionary, 'top.0')).toBeUndefined();
    expect(resolveTranslationKey(dictionary, 'top.length')).toBeUndefined();
  });

  it('never reads what an object inherits', () => {
    expect(resolveTranslationKey(dictionary, 'toString')).toBeUndefined();
    expect(
      resolveTranslationKey(dictionary, 'group.constructor'),
    ).toBeUndefined();
    expect(
      resolveTranslationKey({ a: { b: 'B' } }, '__proto__.a'),
    ).toBeUndefined();
  });
});

describe('interpolate', () => {
  it('fills every placeholder it has a value for and leaves the rest', () => {
    expect(
      interpolate('{count} of {total}, {missing}', { count: 3, total: 'ten' }),
    ).toBe('3 of ten, {missing}');
    expect(interpolate('{a}{a}', { a: 'x' })).toBe('xx');
  });

  it('takes only word characters as a name', () => {
    expect(interpolate('{a b} {} {a-b} {ab}', { 'a b': 1, '': 2, ab: 3 })).toBe(
      '{a b} {} {a-b} 3',
    );
  });

  it('never fills a placeholder from what the values inherit', () => {
    expect(interpolate('{toString}', {})).toBe('{toString}');
  });

  it('puts text in verbatim, $ sequences and braces included', () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        expect(interpolate('<{name}>', { name: text })).toBe(`<${text}>`);
      }),
    );
    expect(interpolate('{name}', { name: "$& $' $1" })).toBe("$& $' $1");
  });
});

describe('formatNumbers', () => {
  it('formats numbers in the locale and leaves text alone', () => {
    expect(
      formatNumbers({ n: 1234.5, s: '1234.5' }, new Intl.NumberFormat('de')),
    ).toEqual({ n: '1.234,5', s: '1234.5' });
  });
});

describe('translate', () => {
  const german = new Intl.NumberFormat('de');

  it('fills the string at the key, numbers in the format', () => {
    expect(translate(dictionary, 'group.name', { name: 1000 }, german)).toBe(
      'Hello 1.000',
    );
  });

  it('shows the key itself where the dictionary has no string', () => {
    expect(translate(dictionary, 'group.none', { name: 1 }, german)).toBe(
      'group.none',
    );
  });
});

describe('translateCount', () => {
  const polish: TranslationTree = {
    n: '{count} wyniku {what}',
    n_one: '{count} wynik {what}',
    n_few: '{count} wyniki {what}',
    n_many: '{count} wyników {what}',
  };
  const say = (count: number, tree = polish) =>
    translateCount(
      tree,
      'n',
      count,
      { what: 'x' },
      new Intl.NumberFormat('pl'),
      new Intl.PluralRules('pl'),
    );

  it("picks the language's own form for the count, filling count and the other values", () => {
    expect(say(1)).toBe('1 wynik x');
    expect(say(3)).toBe('3 wyniki x');
    expect(say(5)).toBe('5 wyników x');
    expect(say(22)).toBe('22 wyniki x');
    expect(say(1.5)).toBe('1,5 wyniku x');
    // Polish groups digits with a no-break space.
    expect(say(12345)).toBe('12\u00a0345 wyników x');
  });

  it('falls back to the base form where the dictionary lacks the variant', () => {
    expect(say(3, { n: '{count} rzeczy' })).toBe('3 rzeczy');
    expect(say(1, { n: '{count} rzeczy', n_few: 'few' })).toBe('1 rzeczy');
  });

  it('shows the base key where the dictionary has no form at all', () => {
    expect(say(1, {})).toBe('n');
  });

  it('counts with the count it is given, over a stray count among the values', () => {
    expect(
      translateCount(
        { n: '{count}' },
        'n',
        2,
        { count: 9 },
        new Intl.NumberFormat('en'),
        new Intl.PluralRules('en'),
      ),
    ).toBe('2');
  });
});

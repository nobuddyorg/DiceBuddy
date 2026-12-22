import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { RECIPES } from '@/engine/forge';
import { parsePool } from '@/engine/notation';

import en from './en.json';
import { baseLanguage, LANGUAGE_REGISTRY, loadDictionary } from './languages';
import { pluralKey, pluralVariants, splitPluralKey } from './plural';
import type { TranslationTree } from './translate';

/** Every registered language with its dictionary, as the app loads it. */
const DICTIONARIES = await Promise.all(
  LANGUAGE_REGISTRY.map(async (entry) => ({
    ...entry,
    dictionary: await loadDictionary(entry.code),
  })),
);

/**
 * Every registered dictionary is complete: exactly en.json's strings, each with the same placeholders, and every
 * counted string in each plural form its language needs. A translator adding a language runs this to see what is left.
 */

function entries(tree: TranslationTree, prefix = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[`${prefix}${key}`, value] as [string, string]]
      : entries(value, `${prefix}${key}.`),
  );
}

const placeholders = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

const english = new Map(entries(en));

/**
 * The keys a JSON text names twice in one object, as dotted paths. JSON.parse keeps the last quietly, so a merge that
 * doubles a block would otherwise go unseen until the copies drift apart.
 */
function duplicateKeys(text: string): string[] {
  const objects: { path: string; keys: Set<string> }[] = [];
  const duplicates: string[] = [];
  let key: string | undefined;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"') {
      let end = index + 1;
      while (text[end] !== '"') end += text[end] === '\\' ? 2 : 1;
      const value = JSON.parse(text.slice(index, end + 1)) as string;
      const top = objects.at(-1);
      if (top && /^\s*:/.test(text.slice(end + 1))) {
        if (top.keys.has(value)) duplicates.push(top.path + value);
        top.keys.add(value);
        key = value;
      }
      index = end;
    } else if (char === '{') {
      const parent = objects.at(-1);
      objects.push({
        path: parent && key !== undefined ? `${parent.path}${key}.` : '',
        keys: new Set(),
      });
    } else if (char === '}') objects.pop();
  }
  return duplicates;
}

/** The counted strings: each key en.json gives a plural variant of (`palette.count` for `palette.count_one`). */
const counted = new Set(
  [...english.keys()].flatMap((key) => {
    const variant = splitPluralKey(key);
    return variant ? [variant.base] : [];
  }),
);

/** The keys a dictionary in `language` must have: en's own strings, each counted one in the language's forms. */
function expectedKeys(language: string): string[] {
  const plain = [...english.keys()].filter((key) => !splitPluralKey(key));
  const forms = [...counted].flatMap((base) =>
    pluralVariants(language).map((category) => pluralKey(base, category)),
  );
  return [...plain, ...forms].sort();
}

describe('the language registry', () => {
  it('lists each language once, by its bare code', () => {
    const codes = LANGUAGE_REGISTRY.map((entry) => entry.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes)
      expect({ code, base: baseLanguage(code) }).toEqual({ code, base: code });
  });

  it('names each language in itself', () => {
    for (const { code, name } of LANGUAGE_REGISTRY)
      expect({
        code,
        name: name.toLocaleLowerCase(code),
      }).toEqual({
        code,
        name: new Intl.DisplayNames([code], { type: 'language' })
          .of(code)!
          .toLocaleLowerCase(code),
      });
  });

  it('holds every dictionary file next to it, and only those', () => {
    const files = readdirSync(import.meta.dirname)
      .filter((file) => file.endsWith('.json'))
      .sort();
    expect(files).toEqual(
      LANGUAGE_REGISTRY.map((entry) => `${entry.code}.json`).sort(),
    );
    for (const { code, dictionary } of DICTIONARIES)
      expect(
        JSON.parse(
          readFileSync(`${import.meta.dirname}/${code}.json`, 'utf8'),
        ) as unknown,
      ).toEqual(dictionary);
  });

  it('names no key twice in a dictionary file', () => {
    for (const { code } of LANGUAGE_REGISTRY)
      expect({
        code,
        duplicates: duplicateKeys(
          readFileSync(`${import.meta.dirname}/${code}.json`, 'utf8'),
        ),
      }).toEqual({ code, duplicates: [] });
  });

  it('finds a key named twice, wherever it is', () => {
    expect(
      duplicateKeys(
        '{"a": {"b": "x", "c": {"d": "\\"}"}}, "b": "y", "e": [{"f": 1}], "a": {"b": "z", "b": "w"}}',
      ),
    ).toEqual(['a', 'a.b']);
  });
});

describe('en.json', () => {
  it('has the base key of every counted string, its "other" form', () => {
    for (const base of counted)
      expect({ base, has: english.has(base) }).toEqual({ base, has: true });
  });
});

describe.each(DICTIONARIES.map((entry) => [entry.code, entry] as const))(
  'the %s dictionary',
  (code, { dictionary }) => {
    const strings = new Map(entries(dictionary));

    it('has exactly the strings en.json has, each counted one in every plural form of the language', () => {
      const keys = [...strings.keys()].sort();
      const expected = expectedKeys(code);
      expect({
        missing: expected.filter((key) => !strings.has(key)),
        extra: keys.filter((key) => !expected.includes(key)),
      }).toEqual({ missing: [], extra: [] });
    });

    it('uses the same placeholders as en.json in every string and every plural form', () => {
      for (const [key, text] of strings) {
        const source = english.get(splitPluralKey(key)?.base ?? key) ?? '';
        expect({ key, placeholders: placeholders(text) }).toEqual({
          key,
          placeholders: placeholders(source),
        });
      }
    });

    it('has no empty texts', () => {
      for (const [key, text] of strings)
        expect({ key, empty: text.trim() === '' }).toEqual({
          key,
          empty: false,
        });
    });
  },
);

/**
 * Strings with a `{count}` that read the same for any count they are given: a tally (`{count} ×`), a unit (`{count} s`),
 * `+{count} more`, `{right} of {count}`, or a count that is never 1 (two or more fingers, players or dice compared).
 */
const COUNT_FREE = new Set([
  'roll.symbolCount',
  'notable.frequencyValue',
  'quiz.chart.count',
  'speech.symbol',
  'timer.seconds',
  'timer.minutes',
  'roll3d.more',
  'quickRoll.more',
  'quiz.progress',
  'quiz.ofCount',
  'pick.status.still',
  'pick.keyboard.pick',
  'pick.keyboard.players',
  'board.dropMany',
  'compare.bonferroni',
  'trophies.showAll',
]);

/** Every source file of the app, tests left out. */
function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !entry.name.includes('.test.')
      ? [path]
      : [];
  });
}

describe('the counted strings in the code', () => {
  const sources = sourceFiles(join(import.meta.dirname, '..')).map((file) => ({
    file,
    text: readFileSync(file, 'utf8'),
  }));

  it('reads each string that counts something in its plural form, or it is one that reads the same for any count', () => {
    // `t('key', { …count… })` fills in a count but always takes the "other" form: "1 dice", "1 rolls".
    const plain = sources.flatMap(({ file, text }) =>
      [...text.matchAll(/\bt\(\s*'([\w.]+)',\s*\{([^{}]*)\}/g)]
        .filter((match) => /\bcount\b/.test(match[2]))
        .map((match) => ({ file, key: match[1] })),
    );
    expect(plain.length).toBeGreaterThan(0);
    expect(plain.filter(({ key }) => !COUNT_FREE.has(key))).toEqual([]);
  });

  it('gives every string read with tCount its plural forms', () => {
    const keys = sources.flatMap(({ text }) =>
      [...text.matchAll(/\btCount\(\s*'([\w.]+)'/g)].map((match) => match[1]),
    );
    expect(keys).toContain('builder.diceCount');
    expect(keys.filter((key) => !counted.has(key))).toEqual([]);
  });

  it('names only strings en.json has: a key it lacks would show on screen as the key itself', () => {
    // Every literal key read with t() or tCount(); one read with tCount needs its base key or a plural form.
    const read = sources.flatMap(({ file, text }) =>
      [...text.matchAll(/\b(t|tCount)\(\s*'([\w.]+)'/g)].map((match) => ({
        file,
        key: match[2],
        exists: english.has(match[2]) || counted.has(match[2]),
      })),
    );
    expect(read.length).toBeGreaterThan(500);
    expect(read.filter(({ exists }) => !exists)).toEqual([]);
  });

  it('leaves out of the count-free list only strings that exist and count', () => {
    for (const key of COUNT_FREE)
      expect({ key, counts: english.get(key)?.includes('{count}') }).toEqual({
        key,
        counts: true,
      });
  });
});

describe('the completeness check', () => {
  it('asks Polish for its few and many forms where English has one', () => {
    const keys = expectedKeys('pl');
    expect(keys).toContain('palette.count_one');
    expect(keys).toContain('palette.count_few');
    expect(keys).toContain('palette.count_many');
    expect(keys).toContain('palette.count');
    expect(keys).not.toContain('palette.count_two');
  });

  it('asks a language without a singular for none', () => {
    const keys = expectedKeys('ja');
    expect(keys).toContain('palette.count');
    expect(keys.filter((key) => splitPluralKey(key))).toEqual([]);
  });
});

describe('the dice forge’s ready-made dice', () => {
  const recipes = Object.entries(RECIPES) as [keyof typeof RECIPES, number][];

  it.each(DICTIONARIES)('say what they should in $code', ({ dictionary }) => {
    const words = new Map(entries(dictionary));
    expect(Object.keys(en.forge.recipe)).toEqual(recipes.map(([name]) => name));
    for (const [name, sides] of recipes) {
      // Faces a die can have, as many as the solid needs, and all of them words: a die that decides has no sum.
      const parsed = parsePool(
        `1d[${words.get(`forge.recipe.${name}.faces`)}]`,
      );
      const faces = parsed.ok ? parsed.pool.entries[0].die.faces : [];
      expect({ name, sides: faces.length }).toEqual({ name, sides });
      expect(faces.every((face) => typeof face === 'string')).toBe(true);
    }
  });
});

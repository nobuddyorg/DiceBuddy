import { describe, expect, it } from 'vitest';

import de from './de.json';
import en from './en.json';

type Tree = { [key: string]: string | Tree };

function entries(tree: Tree, prefix = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[`${prefix}${key}`, value] as [string, string]]
      : entries(value, `${prefix}${key}.`),
  );
}

const placeholders = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('dictionaries', () => {
  const english = new Map(entries(en));
  const german = new Map(entries(de));

  it('have the same keys in English and German', () => {
    expect([...german.keys()].sort()).toEqual([...english.keys()].sort());
  });

  it('use the same placeholders in both languages', () => {
    for (const [key, text] of english)
      expect({
        key,
        placeholders: placeholders(german.get(key) ?? ''),
      }).toEqual({ key, placeholders: placeholders(text) });
  });

  it('have no empty texts', () => {
    for (const [key, text] of [...english, ...german])
      expect({ key, empty: text.trim() === '' }).toEqual({ key, empty: false });
  });
});

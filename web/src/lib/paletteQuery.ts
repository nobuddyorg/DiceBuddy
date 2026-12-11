import type { Pool } from '@/engine/dice';
import type { SumComparison } from '@/engine/reverse';

import { extractNotation, type NotationCheck } from './deepLink';

/** Lower case, accents dropped and ß spelled ss, so "wurfeln" finds "Würfeln". */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ß/g, 'ss')
    .toLowerCase();
}

const isWordStart = (text: string, index: number) =>
  index === 0 || /[\s\-_/(:·.,]/.test(text[index - 1]);

/** How well one query word matches `target`: a substring beats scattered letters, a word start beats the middle. */
function wordScore(word: string, target: string): number | undefined {
  const at = target.indexOf(word);
  if (at >= 0) {
    // Prefer the earliest match at a word start, then any earlier match.
    let best = at;
    for (let i = at; i >= 0; i = target.indexOf(word, i + 1)) {
      if (isWordStart(target, i)) {
        best = i;
        break;
      }
    }
    return (
      100 +
      word.length * 4 +
      (isWordStart(target, best) ? 40 : 0) +
      (best === 0 ? 20 : 0) -
      Math.min(best, 30) * 0.5
    );
  }
  // Letters in order with gaps: "nses" finds "New session". Consecutive letters and word starts count more.
  let score = 0;
  let from = 0;
  let previous = -2;
  for (const char of word) {
    const index = target.indexOf(char, from);
    if (index < 0) return undefined;
    score += 1;
    if (index === previous + 1) score += 5;
    if (isWordStart(target, index)) score += 8;
    score -= Math.min(index - from, 10) * 0.2;
    previous = index;
    from = index + 1;
  }
  return score;
}

/**
 * How well `query` matches `target`, higher is better; undefined when some word of the query is not in it at all.
 * Every word of the query has to match, in any order: "session new" finds "New session".
 */
export function fuzzyScore(query: string, target: string): number | undefined {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return 0;
  const text = normalize(target);
  let total = 0;
  for (const word of words) {
    const score = wordScore(word, text);
    if (score === undefined) return undefined;
    total += score;
  }
  return total;
}

export interface Searchable {
  readonly label: string;
  /** Other words it is found by (synonyms, the other language's word); they count a little less than the label. */
  readonly keywords?: readonly string[];
}

/** The best score of an item's label and keywords for the query. */
export function itemScore(item: Searchable, query: string): number | undefined {
  const scores = [
    fuzzyScore(query, item.label),
    ...(item.keywords ?? []).map((keyword) => {
      const score = fuzzyScore(query, keyword);
      return score === undefined ? undefined : score * 0.9;
    }),
  ].filter((score) => score !== undefined);
  return scores.length === 0 ? undefined : Math.max(...scores);
}

/** The items that match, best first; equally good ones keep their given order. An empty query keeps all. */
export function rank<T extends Searchable>(
  items: readonly T[],
  query: string,
): T[] {
  return items
    .map((item, index) => ({ item, index, score: itemScore(item, query) }))
    .filter(
      (entry): entry is { item: T; index: number; score: number } =>
        entry.score !== undefined,
    )
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.item);
}

/** What a typed query asks for beyond finding a command: dice to roll, or the chance of a sum. */
export type Intent =
  | { readonly kind: 'roll'; readonly notation: string }
  | {
      readonly kind: 'chance';
      readonly notation: string;
      readonly comparison: SumComparison;
      readonly value: number;
    };

// Comparisons in symbols and in words, English and German alike: people type what they say.
const COMPARISON_WORDS: readonly [RegExp, SumComparison, number][] = [
  [/(?:>=|≥|=>)\s*(-?\d+)/u, 'atLeast', 0],
  [/(?:<=|≤|=<)\s*(-?\d+)/u, 'atMost', 0],
  [/(?:^|[^<>=])>\s*(-?\d+)/u, 'atLeast', 1],
  [/(?:^|[^<>=])<\s*(-?\d+)/u, 'atMost', -1],
  [
    /\b(?:at least|min(?:imum)?|mindestens|wenigstens)\s*(-?\d+)/u,
    'atLeast',
    0,
  ],
  [/\b(?:at most|max(?:imum)?|hochstens|maximal)\s*(-?\d+)/u, 'atMost', 0],
  [/(-?\d+)\s*(?:\+|or more|or higher|oder mehr|oder hoher)/u, 'atLeast', 0],
  [/(-?\d+)\s*(?:or less|or lower|oder weniger|oder niedriger)/u, 'atMost', 0],
  [/\b(?:more than|over|mehr als|uber)\s*(-?\d+)/u, 'atLeast', 1],
  [/\b(?:less than|under|weniger als|unter)\s*(-?\d+)/u, 'atMost', -1],
  [/(?:==?|\bexactly|\bgenau)\s*(-?\d+)/u, 'exactly', 0],
];

const CHANCE_WORDS =
  /\b(?:chance|chances|odds|probability|likely|wahrscheinlichkeit|wahrscheinlich|p)\b|p\(|%/u;

/**
 * Reads a query as dice to roll ("3d6+1d8", "roll 2d20", "würfle 3W6") or as a question about a sum
 * ("chance of ≥ 15 with 3d6", "3d6 >= 15", "Wahrscheinlichkeit für mindestens 15 mit 3W6").
 */
export function parseIntent(
  query: string,
  valid: NotationCheck,
): Intent | undefined {
  const notation = extractNotation(query, valid);
  if (notation === undefined) return undefined;
  // The notation itself is taken out first, so its digits are not read as the number asked about.
  const rest = normalize(removeNotation(query, notation));
  for (const [pattern, comparison, shift] of COMPARISON_WORDS) {
    const match = pattern.exec(rest);
    if (match) {
      const value = Number(match[1]) + shift;
      if (Number.isSafeInteger(value))
        return { kind: 'chance', notation, comparison, value };
    }
  }
  if (CHANCE_WORDS.test(rest)) {
    const number = /(?:^|[^\d])(-?\d+)(?!\d)/u.exec(rest);
    if (number)
      return {
        kind: 'chance',
        notation,
        comparison: 'exactly',
        value: Number(number[1]),
      };
  }
  return { kind: 'roll', notation };
}

const VERSUS = /\s+(?:vs\.?|versus|gegen)\s+/iu;

/**
 * Reads a query as two pools head to head: "3d6 vs 2d10", "3d6 versus 2d10", "3W6 gegen 2W10". Each side has to be
 * dice and nothing else, so "3d6 vs 2d10 ≥ 15" stays a chance question.
 */
export function parseVersus(
  query: string,
  valid: NotationCheck,
): readonly [string, string] | undefined {
  const match = VERSUS.exec(query);
  if (!match) return undefined;
  const sides = [
    query.slice(0, match.index),
    query.slice(match.index + match[0].length),
  ].map((side) => {
    const notation = extractNotation(side, valid);
    // The whole side, spaces and the German W aside, must be that notation.
    const bare = (text: string) =>
      normalize(text)
        .replace(/\s+/g, '')
        .replace(/w(?=\d|%|\[)/g, 'd');
    return notation !== undefined && bare(side) === bare(notation)
      ? notation
      : undefined;
  });
  const [a, b] = sides;
  return a !== undefined && b !== undefined ? [a, b] : undefined;
}

/** The query without the notation found in it (as typed, whatever its spacing or `W`). */
function removeNotation(query: string, notation: string): string {
  const compact = notation.toLowerCase();
  // Walk the query, matching the notation's characters while skipping spaces and reading W as d.
  const lower = query.toLowerCase();
  for (let start = 0; start < lower.length; start++) {
    let i = start;
    let j = 0;
    while (i < lower.length && j < compact.length) {
      const a = lower[i];
      const b = compact[j];
      if (a === b || (a === 'w' && b === 'd')) {
        i++;
        j++;
      } else if (/\s/.test(a) && j > 0) i++;
      else break;
    }
    if (j === compact.length) return query.slice(0, start) + query.slice(i);
  }
  return query;
}

/**
 * Whether the exact distribution of a pool's total is cheap enough to work out on every keystroke: the convolutions
 * cost about the square of the range of totals, so a range of a few thousand is instant and 100d1000 is not.
 */
export function cheapToPreview(pool: Pool, maxRange = 6000): boolean {
  let range = 0;
  for (const entry of pool.entries) {
    const numbers = entry.die.faces.filter(
      (face): face is number => typeof face === 'number',
    );
    if (numbers.length !== entry.die.faces.length) return true;
    range += entry.count * (Math.max(...numbers) - Math.min(...numbers));
  }
  return range <= maxRange;
}

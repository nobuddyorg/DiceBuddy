import type { FaceCondition } from '@/engine/distribution';
import type { SumComparison } from '@/engine/reverse';
import type { Question } from '@/state/calculator';

/** Whether a notation reads as a pool: the caller's parser, which knows the named dice. */
export type NotationCheck = (notation: string) => boolean;

/** The Calculator compares up to three pools; a link carries no more. */
export const MAX_LINK_POOLS = 3;

const SUM_COMPARISONS: readonly SumComparison[] = [
  'atLeast',
  'atMost',
  'exactly',
];

/** What a link to the Roll page asks for: a pool to put in, and whether to roll it straight away. */
export interface RollLink {
  readonly dice?: string;
  readonly roll: boolean;
}

/** What a link to the Calculator asks for: the pools to compare and the question. */
export interface CalculatorLink {
  readonly dice: readonly string[];
  readonly question?: Question;
}

/** Each run of whitespace outside `[…]` and `{…}` (custom faces and named dice keep theirs) turned into `+`; `text` is trimmed. */
function plusOutsideBrackets(text: string): string {
  let depth = 0;
  let out = '';
  let pendingSpace = false;
  for (const char of text) {
    if (depth === 0 && /\s/.test(char)) {
      pendingSpace = true;
      continue;
    }
    if (pendingSpace) {
      out += out.endsWith('+') || char === '+' ? '' : '+';
      pendingSpace = false;
    }
    if (char === '[' || char === '{') depth++;
    if ((char === ']' || char === '}') && depth > 0) depth--;
    out += char;
  }
  return out;
}

/**
 * Notation as it arrives in a query parameter. An unencoded `+` (`?dice=2d6+1d8`) reaches the page as a space, so
 * when the text as given is no pool, the spaces between terms are read as the plus signs they were.
 */
export function notationFromParam(value: string, valid: NotationCheck): string {
  const text = value.trim();
  if (valid(text)) return text;
  const repaired = plusOutsideBrackets(text);
  return valid(repaired) ? repaired : text;
}

// One term as people write it in a message: 3d6, d%, 2d[1,2,3], 1{Red d20}, and the German W for Würfel (3W6).
const TERM = String.raw`(?:\d+ ?)?(?:[dDwW](?:\d+|%|\[[^\]\n]*\])|\{[^}\n]+\})`;
const POOL_IN_TEXT = new RegExp(
  String.raw`(?<![\p{L}\p{N}])${TERM}(?:\s*\+\s*${TERM})*`,
  'gu',
);

/** A pool as found in text, compact and with the German `W` as the `d` the engine reads; faces and names left alone. */
function compactNotation(match: string): string {
  return match.replace(/\[[^\]]*\]|\{[^}]*\}|\s|[wW](?=\d|%|\[)/g, (whole) =>
    whole.startsWith('[') || whole.startsWith('{')
      ? whole
      : /\s/.test(whole)
        ? ''
        : 'd',
  );
}

/** The first dice notation in free text ("Fireball: 8d6 fire damage" → `8d6`), or undefined when there is none. */
export function extractNotation(
  text: string,
  valid: NotationCheck,
): string | undefined {
  for (const match of text.matchAll(POOL_IN_TEXT)) {
    const notation = compactNotation(match[0]);
    if (valid(notation)) return notation;
  }
  return undefined;
}

/**
 * The Roll page's parameters: `dice` (and `roll=1` to roll it at once), or what the share sheet hands over
 * (`text`, `title`, `url`), searched for notation. Shared text is only put in, never rolled unasked.
 */
export function parseRollLink(search: string, valid: NotationCheck): RollLink {
  const params = new URLSearchParams(search);
  const dice = params.get('dice');
  if (dice !== null && dice.trim() !== '')
    return {
      dice: notationFromParam(dice, valid),
      roll: params.get('roll') === '1',
    };
  for (const name of ['text', 'title', 'url']) {
    const shared = params.get(name);
    const found = shared === null ? undefined : extractNotation(shared, valid);
    if (found !== undefined) return { dice: found, roll: false };
  }
  return { roll: false };
}

/** `?dice=…` for the Roll page, `&roll=1` when the link should roll it too. */
export function rollLinkSearch(link: RollLink): string {
  const params = new URLSearchParams();
  if (link.dice !== undefined) params.set('dice', link.dice);
  if (link.roll) params.set('roll', '1');
  const search = params.toString();
  return search === '' ? '' : `?${search}`;
}

/** A face condition as one parameter value: `equals:6`, `atLeast:5`, `atMost:2` or `symbol:★`. */
export function conditionParam(condition: FaceCondition): string {
  return condition.kind === 'symbol'
    ? `symbol:${condition.label}`
    : `${condition.kind}:${condition.value}`;
}

function parseInteger(text: string | null): number | undefined {
  // Stryker disable next-line ConditionalExpression: RegExp.test(null) reads "null", which is no integer either; the check is for the types.
  if (text === null || !/^\s*-?\d+\s*$/.test(text)) return undefined;
  const value = Number(text);
  return Number.isSafeInteger(value) ? value : undefined;
}

export function parseCondition(text: string): FaceCondition | undefined {
  const colon = text.indexOf(':');
  // Stryker disable next-line EqualityOperator: a colon first leaves an empty kind, which is none of the kinds either.
  if (colon < 0) return undefined;
  const kind = text.slice(0, colon);
  const rest = text.slice(colon + 1);
  if (kind === 'symbol') return rest === '' ? undefined : { kind, label: rest };
  if (kind !== 'equals' && kind !== 'atLeast' && kind !== 'atMost')
    return undefined;
  const value = parseInteger(rest);
  return value === undefined ? undefined : { kind, value };
}

/**
 * The Calculator's parameters: `dice` (once per pool, at most three) and a question, either a sum
 * (`atLeast=15`, `atMost=4` or `exactly=7`) or a count (`count=2&showing=equals:6`).
 */
export function parseCalculatorLink(
  search: string,
  valid: NotationCheck,
): CalculatorLink {
  const params = new URLSearchParams(search);
  const dice = params
    .getAll('dice')
    .filter((value) => value.trim() !== '')
    .slice(0, MAX_LINK_POOLS)
    .map((value) => notationFromParam(value, valid));
  for (const comparison of SUM_COMPARISONS) {
    const value = parseInteger(params.get(comparison));
    if (value !== undefined)
      return { dice, question: { kind: 'sum', comparison, value } };
  }
  // No count reads as −1, which is no count of dice.
  const count = parseInteger(params.get('count')) ?? -1;
  const showing = params.get('showing');
  const condition = showing === null ? undefined : parseCondition(showing);
  if (count >= 0 && condition !== undefined)
    return {
      dice,
      question: { kind: 'count', atLeast: count, condition },
    };
  return { dice };
}

export function calculatorLinkSearch(link: CalculatorLink): string {
  const params = new URLSearchParams();
  for (const dice of link.dice.slice(0, MAX_LINK_POOLS))
    params.append('dice', dice);
  const question = link.question;
  if (question?.kind === 'sum')
    params.set(question.comparison, String(question.value));
  if (question?.kind === 'count') {
    params.set('count', String(question.atLeast));
    params.set('showing', conditionParam(question.condition));
  }
  const search = params.toString();
  return search === '' ? '' : `?${search}`;
}

/** An absolute link into the app: `origin` + base path + a route (`/`, `/calculator/`) + its search. */
export function appUrl(
  origin: string,
  basePath: string,
  route: string,
  search = '',
): string {
  const base = basePath.replace(/\/+$/, '');
  const path = route.startsWith('/') ? route : `/${route}`;
  return `${origin}${base}${path}${search}`;
}

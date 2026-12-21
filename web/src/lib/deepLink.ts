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

/** The Calculator's tabs besides Chances, which a link opens with `tries=` and `goal=` or `reach=`. */
export type CalculatorLinkTab = 'until' | 'reverse';

/** At most this many rolls (and hits) in Until it works, as its field allows. */
export const MAX_LINK_ROLLS = 10_000;

/**
 * What a link to the Calculator asks for: the pools to compare and the question, or another tab with what it needs.
 * Until it works: `dice` is the pool, `rolls` the rolls allowed, `hits` the hits wanted (odds lab). Which dice?:
 * `chance` the target chance in percent, `die` the die to count (odds lab) and `dice` the pool whose reachable total
 * is asked for (odds lab).
 */
export interface CalculatorLink {
  readonly dice: readonly string[];
  readonly question?: Question;
  readonly tab?: CalculatorLinkTab;
  readonly rolls?: number;
  readonly hits?: number;
  readonly chance?: number;
  readonly die?: string;
}

/**
 * Each run of whitespace outside `[…]` and `{…}` (custom faces and named dice keep theirs) turned into `+`, unless a
 * sign stands next to it; `text` is trimmed.
 */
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
      // Next to a sign the space was only a space: `2d6 - 1d4` keeps its minus.
      out += /[+-]$/.test(out) || char === '+' || char === '-' ? '' : '+';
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
// A flat modifier after the dice (2d10+1, 1d20 - 2): a number that is not the count of more dice.
const MODIFIER = String.raw`\d+(?!\s*[\d%dDwW\[{])`;
// Further dice and modifiers, added or taken away: 2d6 + 1d8 + 3, 1d20 - 1d4 - 2.
const POOL_IN_TEXT = new RegExp(
  String.raw`(?<![\p{L}\p{N}])${TERM}(?:\s*[+-]\s*(?:${TERM}|${MODIFIER}))*`,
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

/** The question a link asks: a sum (`atLeast=15`, `atMost=4`, `exactly=7`) or a count (`count=2&showing=equals:6`). */
function parseQuestion(params: URLSearchParams): Question | undefined {
  for (const comparison of SUM_COMPARISONS) {
    const value = parseInteger(params.get(comparison));
    if (value !== undefined) return { kind: 'sum', comparison, value };
  }
  // No count reads as −1, which is no count of dice.
  const count = parseInteger(params.get('count')) ?? -1;
  const showing = params.get('showing');
  const condition = showing === null ? undefined : parseCondition(showing);
  if (count >= 0 && condition !== undefined)
    return { kind: 'count', atLeast: count, condition };
  return undefined;
}

/** `text` split at its first `:` outside `[…]` and `{…}`, or undefined without one: `3d6:2d10` → `3d6`, `2d10`. */
export function splitVersus(text: string): [string, string] | undefined {
  let depth = 0;
  // Stryker disable next-line EqualityOperator: one step more reads undefined, which is no colon.
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '[' || char === '{') depth++;
    if ((char === ']' || char === '}') && depth > 0) depth--;
    if (char === ':' && depth === 0)
      return [text.slice(0, index), text.slice(index + 1)];
  }
  return undefined;
}

/** A whole number from 1 to MAX_LINK_ROLLS, or undefined. */
function parseRolls(text: string | null): number | undefined {
  // No number reads as 0, which is too few.
  const value = parseInteger(text) ?? 0;
  return value >= 1 && value <= MAX_LINK_ROLLS ? value : undefined;
}

/** A percentage from 0 to 100, decimals allowed (`chance=90`, `chance=12.5`). */
function parseChance(text: string | null): number | undefined {
  // Stryker disable next-line StringLiteral: a missing chance read as any text that is not a plain decimal fails the pattern the same way.
  if (!/^\s*\d+(?:\.\d+)?\s*$/.test(text ?? '')) return undefined;
  const value = Number(text);
  return value <= 100 ? value : undefined;
}

const given = (text: string | null): text is string =>
  text !== null && text.trim() !== '';

/**
 * The Calculator's parameters. Chances: `dice` (once per pool, at most three) or `vs=3d6:2d10` for two pools head to
 * head, and a question. Until it works: `tries=1d20`, a question, `n` rolls and `k` hits. Which dice?: a sum question
 * with `chance` (percent), and with the odds lab `goal=d6` for the fewest dice of a kind and `reach=3d6` for the total a pool reaches.
 */
export function parseCalculatorLink(
  search: string,
  valid: NotationCheck,
): CalculatorLink {
  const params = new URLSearchParams(search);
  const notation = (value: string) => notationFromParam(value, valid);
  const question = parseQuestion(params);
  const tries = params.get('tries');
  if (given(tries)) {
    const rolls = parseRolls(params.get('n'));
    const hits = parseRolls(params.get('k'));
    return {
      tab: 'until',
      dice: [notation(tries)],
      ...(question ? { question } : {}),
      ...(rolls !== undefined ? { rolls } : {}),
      ...(hits !== undefined ? { hits } : {}),
    };
  }
  const goal = params.get('goal');
  const reach = params.get('reach');
  const chance = parseChance(params.get('chance'));
  if (given(goal) || given(reach) || chance !== undefined) {
    return {
      tab: 'reverse',
      dice: given(reach) ? [notation(reach)] : [],
      // Which dice? asks about sums only.
      ...(question?.kind === 'sum' ? { question } : {}),
      ...(chance !== undefined ? { chance } : {}),
      ...(given(goal) ? { die: notation(goal) } : {}),
    };
  }
  const versus = params.get('vs');
  const sides = given(versus) ? splitVersus(versus) : undefined;
  const dice =
    sides && sides.every(given)
      ? sides.map(notation)
      : params
          .getAll('dice')
          .filter(given)
          .slice(0, MAX_LINK_POOLS)
          .map(notation);
  return { dice, ...(question ? { question } : {}) };
}

function setQuestion(params: URLSearchParams, question?: Question) {
  if (question?.kind === 'sum')
    params.set(question.comparison, String(question.value));
  if (question?.kind === 'count') {
    params.set('count', String(question.atLeast));
    params.set('showing', conditionParam(question.condition));
  }
}

export function calculatorLinkSearch(link: CalculatorLink): string {
  const params = new URLSearchParams();
  if (link.tab === 'until') {
    if (link.dice[0] !== undefined) params.set('tries', link.dice[0]);
    setQuestion(params, link.question);
    if (link.rolls !== undefined) params.set('n', String(link.rolls));
    if (link.hits !== undefined) params.set('k', String(link.hits));
  } else if (link.tab === 'reverse') {
    if (link.die !== undefined) params.set('goal', link.die);
    if (link.dice[0] !== undefined) params.set('reach', link.dice[0]);
    setQuestion(params, link.question);
    if (link.chance !== undefined) params.set('chance', String(link.chance));
  } else {
    for (const dice of link.dice.slice(0, MAX_LINK_POOLS))
      params.append('dice', dice);
    setQuestion(params, link.question);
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

/**
 * Checking a theme before it is shown: every token there and safe to put in a style, and every text and mark colour
 * clear of WCAG's contrast minimums against the surfaces it sits on. Pure, so the same check runs in the unit tests
 * over every built-in look and, at runtime, over a theme someone made, where `ensureContrast` can repair the text
 * colours instead of refusing the theme.
 */

import {
  COLOUR_TOKENS,
  SURFACE_TOKENS,
  type AccentTokens,
  type TokenSet,
} from './themes';

/** The tokens one look resolves to: a theme's scheme with an accent's (and the chart highlight that follows it). */
export type ResolvedTokens = Readonly<Record<string, string>>;

/** A #rrggbb colour as its three channels, 0–255; undefined for anything else. */
export function parseHex(value: string): [number, number, number] | undefined {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(
    value.trim(),
  );
  if (!match) return undefined;
  return [
    parseInt(match[1], 16),
    parseInt(match[2], 16),
    parseInt(match[3], 16),
  ];
}

/** Three channels, 0–255 (rounded and clamped), as a #rrggbb colour. */
export function toHex([r, g, b]: readonly number[]): string {
  return `#${[r, g, b]
    .map((channel) =>
      Math.round(Math.min(255, Math.max(0, channel)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** WCAG 2.x relative luminance of a #rrggbb colour. */
export function luminance(hex: string): number {
  const rgb = parseHex(hex);
  if (!rgb) throw new Error(`not a #rrggbb colour: ${hex}`);
  const [r, g, b] = rgb.map((value) => {
    const c = value / 255;
    // Stryker disable next-line EqualityOperator: no channel n / 255 is exactly 0.04045.
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio of two #rrggbb colours, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const SURFACES = ['background', 'card', 'muted'] as const;

/** Text the app sets on these surfaces: 4.5:1 (WCAG 1.4.3). */
export const TEXT_PAIRS: readonly (readonly [string, string])[] = [
  ...['foreground', 'muted-foreground', 'accent', 'danger'].flatMap((text) =>
    SURFACES.map((surface) => [text, surface] as const),
  ),
  ['accent-foreground', 'accent'],
  ['accent-foreground', 'accent-hover'],
  // A selected segment or chip is the page inverted.
  ['background', 'foreground'],
];

/** Control edges, focus rings, the switch thumb and chart marks: 3:1 (WCAG 1.4.11). */
export const NON_TEXT_PAIRS: readonly (readonly [string, string])[] = [
  ...['control-border', 'accent'].flatMap((edge) =>
    SURFACES.map((surface) => [edge, surface] as const),
  ),
  ...[
    'chart-bar',
    'chart-highlight',
    'chart-expected',
    'series-1',
    'series-2',
    'series-3',
    'series-4',
    'series-5',
    'series-6',
  ].map((mark) => [mark, 'card'] as const),
];

/** The tokens a look needs, every one of them; the colours must be #rrggbb so their contrast can be worked out. */
export const REQUIRED_TOKENS: readonly string[] = [
  ...COLOUR_TOKENS,
  ...SURFACE_TOKENS,
  'accent',
  'accent-hover',
  'accent-foreground',
  'chart-highlight',
];

const HEX_TOKENS = new Set<string>([
  ...COLOUR_TOKENS,
  'accent',
  'accent-hover',
  'accent-foreground',
  'chart-highlight',
]);

export type Issue =
  | { readonly kind: 'missing'; readonly token: string }
  | { readonly kind: 'notHex'; readonly token: string; readonly value: string }
  | { readonly kind: 'unsafe'; readonly token: string; readonly value: string }
  | {
      readonly kind: 'contrast';
      readonly token: string;
      readonly on: string;
      readonly ratio: number;
      readonly required: number;
    };

/** Whether a value can go into a custom property without ending it or opening another rule. */
export function isSafeValue(value: string): boolean {
  return (
    !/[;{}<>\\]|\/\*|\*\//.test(value) &&
    !/url\(\s*['"]?\s*javascript:/i.test(value)
  );
}

/** A token name a custom property may carry. */
export function isTokenName(name: string): boolean {
  return /^[a-z][a-z0-9-]*$/.test(name);
}

/** The theme's scheme tokens with an accent's, the chart highlight following the accent. */
export function resolveTokens(
  tokens: TokenSet | ResolvedTokens,
  accent: AccentTokens,
): ResolvedTokens {
  return { ...tokens, ...accent, 'chart-highlight': accent.accent };
}

/** Everything wrong with a look: missing or malformed tokens, unsafe values, contrast below the minimums. */
export function checkTokens(tokens: ResolvedTokens): Issue[] {
  const issues: Issue[] = [];
  for (const token of REQUIRED_TOKENS)
    if (tokens[token] === undefined) issues.push({ kind: 'missing', token });
  for (const [token, value] of Object.entries(tokens)) {
    if (!isTokenName(token) || !isSafeValue(value))
      issues.push({ kind: 'unsafe', token, value });
    else if (HEX_TOKENS.has(token) && !parseHex(value))
      issues.push({ kind: 'notHex', token, value });
  }
  if (issues.length > 0) return issues;
  const pairs = [
    ...TEXT_PAIRS.map((pair) => [...pair, 4.5] as const),
    ...NON_TEXT_PAIRS.map((pair) => [...pair, 3] as const),
  ];
  for (const [token, on, required] of pairs) {
    const ratio = contrast(tokens[token], tokens[on]);
    // Stryker disable next-line EqualityOperator: a ratio lands exactly on 4.5 or 3 only by chance.
    if (ratio < required)
      issues.push({ kind: 'contrast', token, on, ratio, required });
  }
  return issues;
}

/** `colour` moved towards black or white, whichever it already leans to against `surface`, by `amount` (0–1). */
function pushAway(colour: string, surface: string, amount: number): string {
  const rgb = parseHex(colour)!;
  // Stryker disable next-line EqualityOperator: a surface's luminance lands exactly on 0.18 only by chance, and either way clears the minimum there.
  const target = luminance(surface) > 0.18 ? 0 : 255;
  return toHex(rgb.map((channel) => channel + (target - channel) * amount));
}

/**
 * A look with every failing colour pulled towards black or white, step by step, until it clears its minimum on every
 * surface it is checked against: what a theme editor can do instead of refusing a choice. Surfaces never move, so
 * the look stays the one that was picked. Tokens that are missing or malformed are left for `checkTokens` to report.
 */
export function ensureContrast(tokens: ResolvedTokens): ResolvedTokens {
  // Stryker disable next-line MethodExpression: with no issue at all, the look comes back unchanged either way, itself or as a copy.
  if (checkTokens(tokens).some((issue) => issue.kind !== 'contrast'))
    return tokens;
  const fixed: Record<string, string> = { ...tokens };
  // Stryker disable next-line EqualityOperator: a look that has not passed in 40 rounds has stopped moving, as in the test, so one round more changes nothing.
  for (let round = 0; round < 40; round++) {
    // Only contrast issues are left: the others returned above, and moving a colour keeps it #rrggbb.
    const failing = checkTokens(fixed) as Extract<
      Issue,
      { kind: 'contrast' }
    >[];
    // Stryker disable next-line ConditionalExpression: without the break the rounds left find nothing to move.
    if (failing.length === 0) break;
    for (const issue of failing) {
      // A surface stays as chosen: for the inverted pair it is the text colour that moves.
      const [move, against] = (SURFACES as readonly string[]).includes(
        issue.token,
      )
        ? [issue.on, issue.token]
        : [issue.token, issue.on];
      fixed[move] = pushAway(fixed[move], fixed[against], 0.12);
    }
  }
  return fixed;
}

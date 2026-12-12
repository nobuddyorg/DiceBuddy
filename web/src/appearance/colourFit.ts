/**
 * Moving a colour just far enough to be read. The skin editor lets someone pick any colour; when a pick would fall
 * below WCAG's contrast minimum, the colour is not refused but moved, a step at a time, towards black or white until it
 * clears the minimum against every surface it sits on: the nearest colour that passes, so the choice still shows.
 */

import { contrast, luminance, parseHex, toHex } from './themeCheck';

/** Which way a colour may move: text on light surfaces gets darker, on dark ones lighter. */
export type Toward = 'darker' | 'lighter';

/** `a` mixed with `amount` (0–1) of `b`, channel by channel in sRGB, as #rrggbb: how an overlay composites. */
export function mix(a: string, b: string, amount: number): string {
  const from = parseHex(a)!;
  const to = parseHex(b)!;
  return toHex(
    from.map((channel, index) => channel + (to[index] - channel) * amount),
  );
}

/** The lowest contrast of `colour` against any of `against`: what it has to clear. */
export function minContrast(
  colour: string,
  against: readonly string[],
): number {
  return Math.min(...against.map((surface) => contrast(colour, surface)));
}

/** Whether `colour` has at least `ratio` contrast with every one of `against`. */
export function clears(
  colour: string,
  against: readonly string[],
  ratio: number,
): boolean {
  return minContrast(colour, against) >= ratio;
}

/** Where each way ends, and which way its luminance goes. */
const ENDS: Readonly<Record<Toward, { colour: string; sign: number }>> = {
  darker: { colour: '#000000', sign: -1 },
  lighter: { colour: '#ffffff', sign: 1 },
};

/** How finely a colour is moved: in hundredths of the way to black or white. */
export const FIT_STEPS = 100;

/**
 * The colour nearest to `colour`, moved `toward` black or white in hundredths of the way, that has at least `ratio`
 * contrast with every colour in `against`: `colour` itself (as lowercase #rrggbb) when it already has, undefined when
 * not even black or white would. With `beyond`, it must also be darker (or lighter) than every one of them: a light
 * page has to be lighter than what is drawn on it, not just different enough.
 */
export function fitContrast(
  colour: string,
  against: readonly string[],
  ratio: number,
  toward: Toward,
  beyond = false,
): string | undefined {
  const { colour: end, sign } = ENDS[toward];
  const passes = (candidate: string) =>
    clears(candidate, against, ratio) &&
    (!beyond ||
      against.every(
        (other) => sign * (luminance(candidate) - luminance(other)) > 0,
      ));
  for (let step = 0; step <= FIT_STEPS; step++) {
    const candidate = mix(colour, end, step / FIT_STEPS);
    if (passes(candidate)) return candidate;
  }
  return undefined;
}

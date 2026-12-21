// The end card of a roll clip: what it says and where each line goes. Pure; recorder.ts paints it in the theme.

import { poolModifier } from '@/engine/dice';
import { formatPool } from '@/engine/notation';
import { oneIn, rarity } from '@/engine/odds';
import type { TranslationKey, TranslationValues } from '@/i18n/I18nProvider';
import {
  formatModifierTerm,
  formatNumber,
  formatPercent,
  formatSum,
} from '@/lib/format';
import { cachedRollOdds, signedFaces } from '@/state/rolls';
import type { RollRecord } from '@/storage/schema';

export type Translate = (
  key: TranslationKey,
  values?: TranslationValues,
) => string;

/** How a line looks: its size, weight and colour follow from it. */
export type EndCardRole =
  'eyebrow' | 'headline' | 'title' | 'body' | 'accent' | 'brand';

export interface EndCardLine {
  readonly text: string;
  readonly role: EndCardRole;
}

/** The faces are listed for a handful of dice; beyond that the line would be too long to read in a clip. */
export const MAX_LISTED_FACES = 12;
/** A mixed pool of symbols shows its first few counts. */
export const MAX_SYMBOLS = 3;

/**
 * What the end card says about `roll`: the pool, the result, its odds and, for a rare one, how rare. A hidden roll
 * says only that it was hidden: its result is never part of a clip.
 */
export function endCardLines(
  roll: Pick<RollRecord, 'pool' | 'dice' | 'hidden'>,
  t: Translate,
  locale: string,
): EndCardLine[] {
  const eyebrow: EndCardLine = { text: formatPool(roll.pool), role: 'eyebrow' };
  // The app's name, the same in every language.
  const brand: EndCardLine = { text: 'DiceBuddy', role: 'brand' };
  if (roll.hidden)
    return [
      eyebrow,
      { text: '?', role: 'headline' },
      { text: t('clips.card.hidden'), role: 'body' },
      brand,
    ];
  const odds = cachedRollOdds(roll);
  if (odds.kind === 'symbols')
    return [
      eyebrow,
      ...odds.symbols.slice(0, MAX_SYMBOLS).flatMap((symbol): EndCardLine[] => [
        {
          text: t('roll.symbolCount', {
            count: symbol.value,
            symbol: symbol.label,
          }),
          role: 'title',
        },
        {
          text: t('clips.card.exactly', {
            chance: formatPercent(symbol.exactly, locale),
          }),
          role: 'body',
        },
      ]),
      brand,
    ];
  const total = odds.total;
  // A die taken away (the d4 of 1d20-1d4) counts negative: "15 − 3".
  const faces = signedFaces(roll) as number[];
  // "17 + 3": a modifier after the faces, so the total adds up; on its own die too.
  const modifier = poolModifier(roll.pool);
  const rare = rarity(total);
  return [
    eyebrow,
    { text: formatNumber(total.value, locale), role: 'headline' },
    ...((faces.length > 1 || modifier !== 0) && faces.length <= MAX_LISTED_FACES
      ? [
          {
            text:
              formatSum(faces, locale) + formatModifierTerm(modifier, locale),
            role: 'body',
          } as const,
        ]
      : []),
    {
      text: t('clips.card.exactly', {
        chance: formatPercent(total.exactly, locale),
      }),
      role: 'body',
    },
    rare.rare
      ? {
          text: t(
            rare.direction === 'high'
              ? 'clips.card.rareHigh'
              : 'clips.card.rareLow',
            {
              n: formatNumber(oneIn(rare.probability), locale),
            },
          ),
          role: 'accent',
        }
      : {
          text: t('clips.card.atLeast', {
            chance: formatPercent(total.atLeast, locale),
          }),
          role: 'body',
        },
    brand,
  ];
}

/** Each role's text height as a share of the card's shorter side, and its weight. */
export const ROLE_STYLE: Readonly<
  Record<EndCardRole, { readonly size: number; readonly weight: number }>
> = {
  eyebrow: { size: 0.05, weight: 600 },
  headline: { size: 0.24, weight: 700 },
  title: { size: 0.09, weight: 700 },
  body: { size: 0.055, weight: 500 },
  accent: { size: 0.06, weight: 700 },
  brand: { size: 0.04, weight: 600 },
};

/** Space taken by a line, as a multiple of its text height. */
export const LINE_HEIGHT = 1.35;
/** How much of the card the text may take: the rest is margin. */
export const FILL = 0.84;

export interface PlacedLine extends EndCardLine {
  /** The centre of the line, in pixels: text is drawn centred on it. */
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly weight: number;
}

/**
 * Where each line goes on a `width` × `height` card: stacked and centred, each in its role's size, the whole block
 * shrunk to fit the card's height and each line to fit its width. `measure` gives a text's width at a size and weight.
 */
export function endCardLayout(
  lines: readonly EndCardLine[],
  width: number,
  height: number,
  measure: (text: string, size: number, weight: number) => number,
): PlacedLine[] {
  const unit = Math.min(width, height);
  const wanted = lines.map((line) => ROLE_STYLE[line.role].size * unit);
  const block = wanted.reduce((sum, size) => sum + size * LINE_HEIGHT, 0);
  const shrink = Math.min(1, (height * FILL) / block);
  const sized = lines.map((line, index) => {
    const { weight } = ROLE_STYLE[line.role];
    const size = wanted[index] * shrink;
    const measured = measure(line.text, size, weight);
    const fit = Math.min(1, (width * FILL) / measured);
    return { ...line, size: size * fit, weight, room: size * LINE_HEIGHT };
  });
  let y = (height - block * shrink) / 2;
  return sized.map(({ room, ...line }) => {
    const placed = { ...line, x: width / 2, y: y + room / 2 };
    y += room;
    return placed;
  });
}

/**
 * Captions for the clip, as WebVTT: what the end card says, for anyone who cannot see it, from the start of the clip
 * to well past its end. The brand is left out; `&` and `<` are escaped as cue text requires.
 */
export function endCardCaptions(lines: readonly EndCardLine[]): string {
  const text = lines
    .filter((line) => line.role !== 'brand')
    .map((line) => line.text.replaceAll('&', '&amp;').replaceAll('<', '&lt;'))
    .join(' · ');
  return `WEBVTT\n\n00:00:00.000 --> 00:01:00.000\n${text}\n`;
}

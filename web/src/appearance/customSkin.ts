/**
 * Skins made on the device: a world skin copied and made one's own. What is stored, exported and shared is not a whole
 * skin but a recipe of plain choices: a name, the colours of both schemes (#rrggbb only), and the ids of built-in parts
 * (a bundled font, a world's pattern and ornament, a die material, a table, a sound pack, the world whose light, motion
 * and corners it keeps). `toWorldSkin` turns the recipe into a skin with the built-in artwork, so a skin from a file or
 * a QR code can bring no markup, no font and no CSS of its own: nothing but colours and references to what ships.
 *
 * `parseCustomSkin` is the schema check every skin from outside goes through: exactly the fields below, of the right
 * kind and size, the rest dropped; `checkCustomSkin` then holds it to the built-ins' own check (skinCss.ts checkSkin,
 * WCAG AA in both schemes) and, with an image behind the page, to a scrim thick enough to keep the text readable.
 */

import { WORLD_DICE } from '@/components/roll3d/skins';
import { isSoundPackId, type SoundPackId } from '@/feedback/packs';
import { DICE_SKINS, DICE_TABLES } from '@/storage/schema';

import { parseHex } from './themeCheck';
import {
  checkSkin,
  fontFaceCss,
  skinStylesheet,
  type SkinIssue,
} from './skinCss';
import { readableOverImage } from './skinColours';
import type { Scheme } from './themes';
import {
  FONT_FILES,
  isCustomSkinId,
  type CustomSkinId,
  SKIN_IDS,
  worldSkin,
  type FontId,
  type SkinArt,
  type SkinColours,
  type SkinId,
  type WorldSkin,
} from './worldSkins';

/** The fonts a skin can be set in, in the order the editor offers them. */
export const FONT_IDS = Object.keys(FONT_FILES) as FontId[];

/** The die materials a skin can throw: the everyday ones and the worlds'. */
export const SKIN_MATERIALS: readonly string[] = [...DICE_SKINS, ...WORLD_DICE];

/** The tables a skin can throw on: the everyday ones and each world's own (planks, wet sand, sandstone, a circuit board, a star cloth). */
export const SKIN_TABLES: readonly string[] = [
  ...DICE_TABLES,
  'wood',
  'sand',
  'sandstone',
  'circuit',
  'starcloth',
];

/** No artwork at all: a world's pattern or ornament can be left out. */
export const NO_ART = 'none';
export type ArtChoice = SkinId | typeof NO_ART;

/** The longest name a skin may have, in characters. */
export const NAME_LENGTH = 40;

/** How much of the page colour lies over a new background image before anyone changes it. */
export const DEFAULT_SCRIM = 0.7;

export interface CustomSkin {
  /** `my-` and a random part (worldSkins.ts isCustomSkinId): the value of `data-skin` while it is on. */
  readonly id: CustomSkinId;
  readonly name: string;
  /** The world it was made from: it keeps that world's light, motion, corners, heading style and firing effect. */
  readonly base: SkinId;
  readonly schemes: Readonly<Record<Scheme, SkinColours>>;
  readonly font: FontId;
  /** Whose pattern repeats over the page, or none. */
  readonly pattern: ArtChoice;
  /** Whose ornaments sit on the cards and under the titles, or none. */
  readonly ornament: ArtChoice;
  readonly dice: { readonly material: string; readonly table: string };
  readonly sound: SoundPackId;
  /** With an image behind the page: how much of the page colour lies over it, 0–1, so the text stays readable. */
  readonly scrim: number;
}

/** A skin as it is shared: everything but the id, which each device gives it anew. */
export type SkinRecipe = Omit<CustomSkin, 'id'>;

/** The colour tokens of a scheme, every one required. */
export const COLOUR_TOKENS: readonly (keyof SkinColours)[] = [
  'background',
  'foreground',
  'card',
  'muted',
  'muted-foreground',
  'border',
  'control-border',
  'danger',
  'accent',
  'accent-hover',
  'accent-foreground',
  'chart-bar',
  'ornament',
  'glow',
];

/** The font id of a built-in font, by its file. */
function fontId(font: { readonly file: string }): FontId {
  return FONT_IDS.find((id) => FONT_FILES[id].file === font.file)!;
}

/**
 * A new skin of one's own, a copy of a world skin or of another skin made on the device: every colour and choice as
 * it was, under a new id and name.
 */
export function copySkin(
  from: WorldSkin | CustomSkin,
  id: CustomSkinId,
  name: string,
): CustomSkin {
  if ('base' in from) return { ...recipeOf(from), id, name };
  const base = from.id as SkinId;
  return {
    id,
    name,
    base,
    schemes: from.schemes,
    font: fontId(from.font.display),
    pattern: base,
    ornament: base,
    dice: from.dice,
    sound: from.sound,
    scrim: DEFAULT_SCRIM,
  };
}

const EMPTY_ART: SkinArt = { width: 1, height: 1, opacity: 1, markup: '' };

function artOf(
  choice: ArtChoice,
  part: 'pattern' | 'ornament' | 'divider',
): SkinArt {
  return choice === NO_ART ? EMPTY_ART : worldSkin(choice)![part];
}

/**
 * The skin a recipe makes: its colours and choices over its base world, the artwork the built-in skins' own. A font
 * whose figures are old style (IM Fell) sets a roll's numbers in Cormorant's lining ones, as the cosmic horror skin does;
 * so does one whose 1 reads as an I (Marcellus), as the ocean skin does.
 */
export function toWorldSkin(skin: CustomSkin): WorldSkin {
  const base = worldSkin(skin.base)!;
  const font = FONT_FILES[skin.font];
  return {
    id: skin.id,
    name: skin.name,
    schemes: skin.schemes,
    font: {
      display: font,
      numeral:
        skin.font === 'fell' || skin.font === 'marcellus'
          ? FONT_FILES.cormorant
          : font,
      case: base.font.case,
      tracking: base.font.tracking,
    },
    radius: base.radius,
    ambient: base.ambient,
    pattern: artOf(skin.pattern, 'pattern'),
    ornament: artOf(skin.ornament, 'ornament'),
    divider: artOf(skin.ornament, 'divider'),
    // The scenery belongs with the pattern: whose pattern covers the page, whose land lies along its foot.
    ...(skin.pattern === NO_ART
      ? {}
      : { scenery: worldSkin(skin.pattern)!.scenery }),
    motion: base.motion,
    dice: skin.dice,
    sound: skin.sound,
    effect: base.effect,
  };
}

/**
 * The stylesheet of skins made on the device, as skinStylesheet writes the built-ins', with each selector made one
 * attribute stronger: put on the page at runtime, it may land before the app's stylesheet, and must still outrank the
 * palette and accent rules there.
 */
export function customSkinStylesheet(skins: readonly WorldSkin[]): string {
  return skinStylesheet(skins).replace(
    /\[data-skin=/g,
    '[data-skin][data-skin=',
  );
}

/**
 * What the <style> of the active skin holds (appearance.ts SKIN_FONTS_ID): its @font-face rules, the files under
 * `basePath`, and for a skin made on the device, which has no rule in the app's stylesheet, its tokens too.
 */
export function skinPageCss(skin: WorldSkin, basePath: string): string {
  const fonts = fontFaceCss(skin, basePath);
  return isCustomSkinId(skin.id)
    ? `${fonts}\n${customSkinStylesheet([skin])}`
    : fonts;
}

export type CustomSkinIssue =
  | SkinIssue
  | { readonly kind: 'scrim'; readonly scheme: Scheme; readonly scrim: number };

/**
 * Everything wrong with a skin made on the device: what checkSkin finds in the skin it makes (an id that is not one of
 * ours, colours below WCAG AA in either scheme, references to parts that do not exist), and, when an image lies
 * behind the page, text that would not stay readable over it under the skin's scrim (skinColours.ts). Empty: it can be
 * shown.
 */
export function checkCustomSkin(
  skin: CustomSkin,
  hasImage: boolean,
): CustomSkinIssue[] {
  const issues: CustomSkinIssue[] = checkSkin(toWorldSkin(skin));
  if (!isCustomSkinId(skin.id)) issues.push({ kind: 'id', value: skin.id });
  if (hasImage)
    for (const scheme of ['light', 'dark'] as const)
      if (!readableOverImage(skin.schemes[scheme], skin.scrim))
        issues.push({ kind: 'scrim', scheme, scrim: skin.scrim });
  return issues;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function oneOf<T extends string>(
  options: readonly T[],
  value: unknown,
): value is T {
  return (options as readonly unknown[]).includes(value);
}

/** A name as stored: control characters and surrounding space gone, at most NAME_LENGTH characters; undefined if empty. */
export function cleanName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  // Characters, not UTF-16 units, so a name is never cut through an emoji.
  const name = [...value.replace(/\p{Cc}/gu, '').trim()]
    .slice(0, NAME_LENGTH)
    .join('')
    .trim();
  return name === '' ? undefined : name;
}

function parseColours(value: unknown): SkinColours | undefined {
  if (!isRecord(value)) return undefined;
  const colours: Record<string, string> = {};
  for (const token of COLOUR_TOKENS) {
    const colour = value[token];
    if (typeof colour !== 'string' || colour.length !== 7 || !parseHex(colour))
      return undefined;
    colours[token] = colour.toLowerCase();
  }
  return colours as unknown as SkinColours;
}

/**
 * A recipe from outside (a file, a QR code, an export, the store) as the fields above and nothing else, each checked
 * for its kind, its size and, for references, against what ships; undefined if any is missing or wrong. Fields it does
 * not know are dropped, never passed on. Contrast is checkCustomSkin's to judge.
 */
export function parseCustomSkin(raw: unknown): SkinRecipe | undefined {
  if (!isRecord(raw)) return undefined;
  const name = cleanName(raw.name);
  const schemes = isRecord(raw.schemes) ? raw.schemes : {};
  const light = parseColours(schemes.light);
  const dark = parseColours(schemes.dark);
  const dice = isRecord(raw.dice) ? raw.dice : {};
  const art = [NO_ART, ...SKIN_IDS] as const;
  if (
    name === undefined ||
    !oneOf(SKIN_IDS, raw.base) ||
    light === undefined ||
    dark === undefined ||
    !oneOf(FONT_IDS, raw.font) ||
    !oneOf(art, raw.pattern) ||
    !oneOf(art, raw.ornament) ||
    !oneOf(SKIN_MATERIALS, dice.material) ||
    !oneOf(SKIN_TABLES, dice.table) ||
    !isSoundPackId(raw.sound) ||
    typeof raw.scrim !== 'number' ||
    !(raw.scrim >= 0 && raw.scrim <= 1)
  )
    return undefined;
  return {
    name,
    base: raw.base,
    schemes: { light, dark },
    font: raw.font,
    pattern: raw.pattern,
    ornament: raw.ornament,
    dice: { material: dice.material, table: dice.table },
    sound: raw.sound,
    scrim: Math.round(raw.scrim * 100) / 100,
  };
}

/** A skin as it is shared: its recipe, the id left behind. */
export function recipeOf(skin: CustomSkin): SkinRecipe {
  return {
    name: skin.name,
    base: skin.base,
    schemes: skin.schemes,
    font: skin.font,
    pattern: skin.pattern,
    ornament: skin.ornament,
    dice: skin.dice,
    sound: skin.sound,
    scrim: skin.scrim,
  };
}

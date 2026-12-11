// The dice skins and table surfaces: a registry from id to definition. A definition gives its colours and material
// settings per theme, the style of its labels and, if the standard physical material or mat will not do, a factory
// that builds its own. The renderer (stage.ts) only asks the registry, so a new skin or surface – a themed world's
// forged iron or jade, wood or slate – is one `registerDiceSkin` / `registerSurface` call, and its code can arrive in
// its own chunk through a loader. Pure apart from types: three.js is imported by the factories themselves.

import type { Material, Object3D, Texture } from 'three';

export type Theme = 'light' | 'dark';

/** How labels are lettered on a skin's faces. */
export interface LabelStyle {
  /** A CSS font family list; the font must be available offline (system fonts, or bundled with the skin). */
  readonly fontFamily: string;
  readonly fontWeight: number;
}

export interface SkinLook {
  /** The definition this look came from (the finish 'auto' resolved to). */
  readonly finish: string;
  readonly body: string;
  readonly ink: string;
  /** Highlights: a standard die's top value, the d6's single pip, the landing glow. */
  readonly accent: string;
  readonly roughness: number;
  /** Roughness of the inked labels: matte paint in a glossy body, or enamel in metal. */
  readonly inkRoughness: number;
  readonly metalness: number;
  readonly clearcoat: number;
  readonly clearcoatRoughness: number;
  /** Glass lets light through; 0 for the rest. */
  readonly transmission: number;
  readonly sheen: number;
  /** Fine streaks in the roughness, as on brushed metal. */
  readonly brushed: boolean;
  /** Something painted into the body under the labels: a stone's veins, a dragon's scales, wood grain (textures.ts). */
  readonly motif?: Motif;
  /** How dark the shadow under a die is, as a share of a solid one; glass lets light through. */
  readonly shadow: number;
  readonly label: LabelStyle;
}

/** The motifs textures.ts can paint into a body, each in one colour over the body's. */
export const MOTIFS = [
  'veins',
  'pearl',
  'scales',
  'swirl',
  'grain',
  'nacre',
  'strata',
  'circuit',
  'crystal',
] as const;

export interface Motif {
  readonly kind: (typeof MOTIFS)[number];
  readonly colour: string;
}

/** The painted faces a material is made from (textures.ts): colour, surface (r transmission, g roughness, b metalness), labels. */
export interface FaceMaps {
  readonly colour: Texture;
  readonly surface: Texture;
  readonly labels: Texture;
}

export interface DiceSkinDefinition {
  readonly id: string;
  readonly look: (theme: Theme) => SkinLook;
  /** The tens die of a percentile pair, which must stand apart from the units die. */
  readonly tens?: (theme: Theme) => SkinLook;
  /**
   * Builds the die's material, instead of the standard physical one. It must light the labels with `emissiveIntensity`
   * (the landing glow) if it has that property; the renderer disposes the material after the throw.
   */
  readonly material?: (maps: FaceMaps, look: SkinLook) => Material;
}

export interface TableLook {
  readonly surface: string;
  /** The mat's colour; undefined when the dice land on nothing but their shadows. */
  readonly colour?: string;
  readonly roughness: number;
  /** How strong the grain is: fine fibres on the mat, stone on slate. */
  readonly grain: number;
  /** Opacity of the cast shadow on the bare page. */
  readonly shadow: number;
  /** Specks of starlight sprinkled over the mat, in this colour (textures.ts paintTable). */
  readonly stars?: string;
}

export interface SurfaceDefinition {
  readonly id: string;
  readonly look: (theme: Theme) => TableLook;
  /**
   * Builds the surface, top face at y = 0, at least `width` × `depth` around the origin, instead of the standard mat.
   * It should receive shadows; the renderer disposes its geometry and materials after the throw.
   */
  readonly create?: (
    size: { width: number; depth: number },
    look: TableLook,
  ) => Object3D;
}

type Entry<T> = T | (() => Promise<T>);

const skins = new Map<string, Entry<DiceSkinDefinition>>();
const surfaces = new Map<string, Entry<SurfaceDefinition>>();

/** Adds a skin, or a loader that fetches it (its own chunk) the first time it is used. */
export function registerDiceSkin(
  id: string,
  definition: Entry<DiceSkinDefinition>,
): void {
  skins.set(id, definition);
}

export function registerSurface(
  id: string,
  definition: Entry<SurfaceDefinition>,
): void {
  surfaces.set(id, definition);
}

async function load<T>(map: Map<string, Entry<T>>, id: string) {
  const entry = map.get(id);
  if (typeof entry === 'function')
    map.set(id, await (entry as () => Promise<T>)());
}

/** Fetches the skin and surface of a look if they come in their own chunks; throws are drawn only after this. */
export async function prepareLook(skin: string, surface: string) {
  await Promise.all([load(skins, skin), load(surfaces, surface)]);
}

const STANDARD_LABEL: LabelStyle = {
  fontFamily:
    'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  fontWeight: 650,
};

const base = {
  inkRoughness: 0.75,
  metalness: 0,
  clearcoat: 0,
  clearcoatRoughness: 0.3,
  transmission: 0,
  sheen: 0,
  brushed: false,
  shadow: 1,
  label: STANDARD_LABEL,
};

const graphite: DiceSkinDefinition = {
  id: 'graphite',
  look: () => ({
    ...base,
    finish: 'graphite',
    body: '#2a2a2f',
    ink: '#f4f4f5',
    accent: '#a5b4fc',
    roughness: 0.58,
    clearcoat: 0.35,
    clearcoatRoughness: 0.45,
    inkRoughness: 0.5,
  }),
};

const ivory: DiceSkinDefinition = {
  id: 'ivory',
  look: () => ({
    ...base,
    finish: 'ivory',
    body: '#f1eee7',
    ink: '#1d1d22',
    accent: '#4f46e5',
    roughness: 0.42,
    clearcoat: 0.6,
    clearcoatRoughness: 0.22,
    sheen: 0.4,
  }),
};

const resin: DiceSkinDefinition = {
  id: 'resin',
  look: (theme) => ({
    ...base,
    finish: 'resin',
    body: theme === 'light' ? '#4f46e5' : '#5850ec',
    ink: '#ffffff',
    accent: '#c7d2fe',
    roughness: 0.32,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    inkRoughness: 0.6,
  }),
  // Indigo tens beside indigo units would not read: the tens die takes the theme's neutral.
  tens: (theme) => (theme === 'light' ? graphite : ivory).look(theme),
};

const glass: DiceSkinDefinition = {
  id: 'glass',
  look: (theme) => ({
    ...base,
    finish: 'glass',
    body: theme === 'light' ? '#eceeff' : '#dfe3ff',
    // Labels are opaque paint inside the clear body: dark on a light page, light on a dark one.
    ink: theme === 'light' ? '#1e1b4b' : '#f8fafc',
    accent: theme === 'light' ? '#4338ca' : '#c7d2fe',
    roughness: 0.06,
    inkRoughness: 0.55,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    transmission: 1,
    shadow: 0.45,
  }),
};

const metal: DiceSkinDefinition = {
  id: 'metal',
  look: (theme) => ({
    ...base,
    finish: 'metal',
    body: theme === 'light' ? '#c4c8cf' : '#aeb3bb',
    ink: '#141417',
    accent: '#3730a3',
    roughness: 0.3,
    inkRoughness: 0.8,
    metalness: 1,
    brushed: true,
  }),
};

// Auto follows the theme: ivory on light, graphite on dark.
const auto: DiceSkinDefinition = {
  id: 'auto',
  look: (theme) => (theme === 'light' ? ivory : graphite).look(theme),
};

// The world skins' dice (lib/worldSkins.ts): not offered on their own, each comes with its world. Their labels are set
// in the world's numeral font, which is loaded while that world is on; the fallbacks stand in until it has arrived.

const RUNESTONE: SkinLook = {
  ...base,
  finish: 'runestone',
  body: '#3b3631',
  ink: '#ffb25c',
  accent: '#ffe0a8',
  roughness: 0.74,
  inkRoughness: 0.35,
  clearcoat: 0.12,
  motif: { kind: 'veins', colour: '#7a7068' },
  label: { fontFamily: "'Cinzel', Georgia, serif", fontWeight: 700 },
};

/** Dwarf: dark granite shot with paler veins, the numbers glowing like metal fresh from the forge. */
const runestone: DiceSkinDefinition = {
  id: 'runestone',
  look: () => RUNESTONE,
  tens: () => ({
    ...RUNESTONE,
    body: '#5a4a3c',
    motif: { kind: 'veins', colour: '#8c7a68' },
  }),
};

const MOONSTONE: SkinLook = {
  ...base,
  finish: 'moonstone',
  body: '#e6ecf2',
  ink: '#1f3a52',
  accent: '#2f6b4f',
  roughness: 0.24,
  inkRoughness: 0.55,
  clearcoat: 1,
  clearcoatRoughness: 0.08,
  sheen: 0.8,
  motif: { kind: 'pearl', colour: '#bcd0f2' },
  label: {
    fontFamily: "'Cormorant Garamond', Garamond, Georgia, serif",
    fontWeight: 600,
  },
};

/** Elven: pale moonstone with a pearly sheen, the numbers in deep night blue. */
const moonstone: DiceSkinDefinition = {
  id: 'moonstone',
  look: () => MOONSTONE,
  tens: () => ({
    ...MOONSTONE,
    body: '#cfe3d6',
    motif: { kind: 'pearl', colour: '#a6d3bd' },
  }),
};

const DRAGONSCALE: SkinLook = {
  ...base,
  finish: 'dragonscale',
  body: '#5c0f0c',
  ink: '#f3c25a',
  accent: '#ffe7a3',
  roughness: 0.36,
  inkRoughness: 0.3,
  clearcoat: 0.8,
  clearcoatRoughness: 0.18,
  motif: { kind: 'scales', colour: '#2b0605' },
  label: {
    fontFamily: "'Grenze Gotisch', 'Old English Text MT', Georgia, serif",
    fontWeight: 600,
  },
};

/** Dragon: deep crimson scales under a lacquer, the numbers in hoard gold. */
const dragonscale: DiceSkinDefinition = {
  id: 'dragonscale',
  look: () => DRAGONSCALE,
  tens: () => ({
    ...DRAGONSCALE,
    body: '#211a17',
    motif: { kind: 'scales', colour: '#0d0a09' },
  }),
};

const ABYSSAL: SkinLook = {
  ...base,
  finish: 'abyssal',
  body: '#0d3b36',
  ink: '#7dffd0',
  accent: '#d2fff1',
  roughness: 0.2,
  inkRoughness: 0.4,
  clearcoat: 1,
  clearcoatRoughness: 0.05,
  motif: { kind: 'swirl', colour: '#061f1c' },
  // The world's numeral face: lining figures, where its display face has old-style ones.
  label: {
    fontFamily: "'Cormorant Garamond', Garamond, Georgia, serif",
    fontWeight: 600,
  },
};

/** Cosmic horror: glossy deep-sea green with dark currents, the numbers bioluminescent. */
const abyssal: DiceSkinDefinition = {
  id: 'abyssal',
  look: () => ABYSSAL,
  tens: () => ({
    ...ABYSSAL,
    body: '#2a1f3d',
    motif: { kind: 'swirl', colour: '#150f20' },
  }),
};

const OAK: SkinLook = {
  ...base,
  finish: 'oak',
  body: '#c08a52',
  ink: '#2a170a',
  accent: '#6b1d0b',
  roughness: 0.66,
  inkRoughness: 0.9,
  clearcoat: 0.25,
  clearcoatRoughness: 0.4,
  motif: { kind: 'grain', colour: '#8a5a2e' },
  label: { fontFamily: "'Rye', Rockwell, Georgia, serif", fontWeight: 400 },
};

/** Western: honey oak with its grain, the numbers burnt in. */
const oak: DiceSkinDefinition = {
  id: 'oak',
  look: () => OAK,
  // Dark walnut beside the oak, branded in pale ink.
  tens: () => ({
    ...OAK,
    body: '#5a3a22',
    ink: '#f2e4cc',
    accent: '#ffd9a0',
    motif: { kind: 'grain', colour: '#3a2414' },
  }),
};

const NACRE: SkinLook = {
  ...base,
  finish: 'nacre',
  body: '#bcd3ec',
  ink: '#0d2a52',
  accent: '#1d5fbf',
  roughness: 0.22,
  inkRoughness: 0.5,
  clearcoat: 1,
  clearcoatRoughness: 0.06,
  sheen: 0.7,
  motif: { kind: 'nacre', colour: '#f3e8f7' },
  // The world's numeral face: Marcellus's 1 would read as an I.
  label: {
    fontFamily: "'Cormorant Garamond', Garamond, Georgia, serif",
    fontWeight: 600,
  },
};

/** Ocean: mother-of-pearl in sea blue, its layers lying in soft waves, the numbers in the deep's navy. */
const nacre: DiceSkinDefinition = {
  id: 'nacre',
  look: () => NACRE,
  // Deep blue sea glass beside the pearl, the numbers in foam white.
  tens: () => ({
    ...NACRE,
    body: '#2f5f8f',
    ink: '#eaf3ff',
    accent: '#bfe0ff',
    motif: { kind: 'nacre', colour: '#5b8fc4' },
  }),
};

const LAPIS: SkinLook = {
  ...base,
  finish: 'lapis',
  body: '#1d3a7a',
  ink: '#f0c75e',
  accent: '#fff0b8',
  roughness: 0.3,
  inkRoughness: 0.25,
  clearcoat: 0.7,
  clearcoatRoughness: 0.2,
  motif: { kind: 'veins', colour: '#d4a93c' },
  label: {
    fontFamily: "'El Messiri', Optima, Georgia, serif",
    fontWeight: 600,
  },
};

/** Desert: polished lapis flecked with gold, the numbers gilded. */
const lapis: DiceSkinDefinition = {
  id: 'lapis',
  look: () => LAPIS,
  // Sandstone beside the lapis, its layers showing, the numbers cut dark.
  tens: () => ({
    ...LAPIS,
    body: '#dcbc82',
    ink: '#2a1a05',
    accent: '#7a1f0f',
    roughness: 0.82,
    inkRoughness: 0.9,
    clearcoat: 0,
    motif: { kind: 'strata', colour: '#a77d45' },
  }),
};

const NEON: SkinLook = {
  ...base,
  finish: 'neon',
  body: '#120d1c',
  ink: '#ff5cc8',
  accent: '#7af7ff',
  roughness: 0.18,
  inkRoughness: 0.25,
  clearcoat: 1,
  clearcoatRoughness: 0.04,
  motif: { kind: 'circuit', colour: '#1f6f86' },
  label: {
    fontFamily: "'Oxanium', Eurostile, 'Arial Narrow', sans-serif",
    fontWeight: 600,
  },
};

/** Cyberpunk: smoked acrylic over circuit traces, the numbers in neon pink. */
const neon: DiceSkinDefinition = {
  id: 'neon',
  look: () => NEON,
  // Chrome beside the acrylic, its numbers etched in deep violet.
  tens: () => ({
    ...NEON,
    body: '#b9c0cc',
    ink: '#24082c',
    accent: '#a3136b',
    roughness: 0.22,
    metalness: 1,
    motif: { kind: 'circuit', colour: '#8b93a3' },
  }),
};

const AMETHYST: SkinLook = {
  ...base,
  finish: 'amethyst',
  body: '#4a1d78',
  ink: '#f7e7b4',
  accent: '#fff6d6',
  roughness: 0.16,
  inkRoughness: 0.35,
  clearcoat: 1,
  clearcoatRoughness: 0.05,
  sheen: 0.5,
  motif: { kind: 'crystal', colour: '#9b6ad6' },
  label: {
    fontFamily: "'Metamorphous', 'Palatino Linotype', Georgia, serif",
    fontWeight: 400,
  },
};

/** Arcane: amethyst cut in facets, the numbers glowing like gilded glyphs. */
const amethyst: DiceSkinDefinition = {
  id: 'amethyst',
  look: () => AMETHYST,
  // A midnight-blue stone beside the violet one, its facets catching the same gold.
  tens: () => ({
    ...AMETHYST,
    body: '#1b1a4a',
    motif: { kind: 'crystal', colour: '#4b4a9a' },
  }),
};

/** The world skins' dice, by id. */
export const WORLD_DICE = [
  'runestone',
  'moonstone',
  'dragonscale',
  'abyssal',
  'oak',
  'nacre',
  'lapis',
  'neon',
  'amethyst',
] as const;

for (const definition of [
  graphite,
  ivory,
  glass,
  metal,
  resin,
  auto,
  runestone,
  moonstone,
  dragonscale,
  abyssal,
  oak,
  nacre,
  lapis,
  neon,
  amethyst,
])
  registerDiceSkin(definition.id, definition);

/** Whether a skin (or a loader for one) is registered under this id. */
export function hasDiceSkin(id: string): boolean {
  return skins.has(id);
}

/** A registered skin, or 'auto' while one that loads in its own chunk has not arrived (or is unknown). */
function skinDefinition(id: string): DiceSkinDefinition {
  const entry = skins.get(id);
  if (entry && typeof entry !== 'function') return entry;
  return skinDefinition('auto');
}

export function skinLook(skin: string, theme: Theme): SkinLook {
  return skinDefinition(skin).look(theme);
}

/** The tens die of a percentile pair: the skin's own tens look, else indigo resin. */
export function tensLook(skin: string, theme: Theme): SkinLook {
  const definition = skinDefinition(skin);
  return definition.tens?.(theme) ?? resin.look(theme);
}

/** The material factory of a skin, if it brings its own. */
export function skinMaterial(skin: string) {
  return skinDefinition(skin).material;
}

/** The relative luminance of a `#rrggbb` colour (WCAG). */
export function luminance(hex: string): number {
  const channel = (index: number) => {
    const c = parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
    // Stryker disable next-line EqualityOperator: no 8-bit channel is exactly 0.04045 (10.31 / 255)
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** A named die keeps its colour: as the body of opaque dice and the tint of glass; ink to match. */
export function tinted(look: SkinLook, colour: string | undefined): SkinLook {
  if (!colour || !/^#[0-9a-f]{6}$/i.test(colour)) return look;
  if (look.finish === 'glass') return { ...look, body: colour };
  const ink =
    // Stryker disable next-line EqualityOperator: no colour is exactly as far from white as from the dark ink
    contrast(colour, '#ffffff') >= contrast(colour, '#141417')
      ? '#ffffff'
      : '#141417';
  return { ...look, body: colour, ink, accent: ink };
}

const none: SurfaceDefinition = {
  id: 'none',
  look: (theme) => ({
    surface: 'none',
    roughness: 1,
    grain: 0,
    shadow: theme === 'light' ? 0.2 : 0.55,
  }),
};
const mat: SurfaceDefinition = {
  id: 'mat',
  look: (theme) => ({
    surface: 'mat',
    colour: theme === 'light' ? '#dedee3' : '#1d1d21',
    roughness: 0.92,
    grain: 0.04,
    shadow: 1,
  }),
};
const slate: SurfaceDefinition = {
  id: 'slate',
  look: (theme) => ({
    surface: 'slate',
    colour: theme === 'light' ? '#3a3b41' : '#26272c',
    roughness: 0.78,
    grain: 0.1,
    shadow: 1,
  }),
};

/** Planks of a saloon table, for the western world. */
const wood: SurfaceDefinition = {
  id: 'wood',
  look: (theme) => ({
    surface: 'wood',
    colour: theme === 'light' ? '#8a5a36' : '#4a2f1c',
    roughness: 0.7,
    grain: 0.08,
    shadow: 1,
  }),
};

/** Wet sand at the water's edge, for the ocean world: its grain the sand's speckle. */
const sand: SurfaceDefinition = {
  id: 'sand',
  look: (theme) => ({
    surface: 'sand',
    colour: theme === 'light' ? '#c2b08e' : '#4a4234',
    roughness: 0.95,
    grain: 0.14,
    shadow: 1,
  }),
};

/** A slab of sandstone, for the desert world. */
const sandstone: SurfaceDefinition = {
  id: 'sandstone',
  look: (theme) => ({
    surface: 'sandstone',
    colour: theme === 'light' ? '#b8925a' : '#5c4526',
    roughness: 0.9,
    grain: 0.14,
    shadow: 1,
  }),
};

/** A velvet cloth of midnight blue sprinkled with stars, a star chart for the arcane world. */
const starcloth: SurfaceDefinition = {
  id: 'starcloth',
  look: (theme) => ({
    surface: 'starcloth',
    colour: theme === 'light' ? '#2a3466' : '#161c3c',
    roughness: 0.94,
    grain: 0.05,
    shadow: 1,
    stars: theme === 'light' ? '#f3e8ff' : '#d8c8ff',
  }),
};

for (const definition of [none, mat, slate, wood, sand, sandstone, starcloth])
  registerSurface(definition.id, definition);

// A circuit board for the cyberpunk world: it builds its own mesh with three.js, so it comes in its own chunk.
registerSurface('circuit', () =>
  import('./circuitBoard').then((module) => module.circuit),
);

/** Whether a surface (or a loader for one) is registered under this id. */
export function hasSurface(id: string): boolean {
  return surfaces.has(id);
}

function surfaceDefinition(id: string): SurfaceDefinition {
  const entry = surfaces.get(id);
  if (entry && typeof entry !== 'function') return entry;
  return surfaceDefinition('none');
}

export function tableLook(surface: string, theme: Theme): TableLook {
  return surfaceDefinition(surface).look(theme);
}

/** The surface factory of a surface, if it brings its own. */
export function surfaceFactory(surface: string) {
  return surfaceDefinition(surface).create;
}

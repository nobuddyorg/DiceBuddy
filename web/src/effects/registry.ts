import type { EffectFactory } from './types';

/**
 * The firing effects of the start player picker, each a canvas renderer loaded on demand, and which one goes with
 * which look of the app.
 *
 * A theme or skin picks its effect in one of three ways, strongest first:
 * 1. `data-pick-effect="<effect id>"` on `<html>`: a theme that knows its effect says so directly;
 * 2. `declareEffect('<skin or palette id>', '<effect id>')` from a theme registry, at start-up;
 * 3. the built-in table below, keyed by `data-skin`, then `data-palette` on `<html>`.
 * Anything unknown falls back to the default, so a new theme never breaks the picker.
 */
export const EFFECT_IDS = [
  'shockwave',
  'starburst',
  'ribbons',
  'confetti',
  'ripple',
  'forge',
  'leaves',
  'dragonfire',
  'rift',
  'gunsmoke',
  'splash',
  'sandstorm',
  'glitch',
  'sigil',
] as const;
export type EffectId = (typeof EFFECT_IDS)[number];

export const DEFAULT_EFFECT: EffectId = 'shockwave';

export interface EffectDefinition {
  readonly id: EffectId;
  /** The colour the dark stage is tinted with while this effect is active. */
  readonly tint: string;
  /** Loads the renderer; each one is a chunk of its own, fetched only when it is needed. */
  readonly load: () => Promise<EffectFactory>;
}

// Each import() written out in full: the bundler needs the literal path to split the chunk.
export const EFFECTS: Readonly<Record<EffectId, EffectDefinition>> = {
  shockwave: {
    id: 'shockwave',
    tint: '#4f46e5',
    load: () => import('./renderers/shockwave').then((m) => m.create),
  },
  starburst: {
    id: 'starburst',
    tint: '#1d4ed8',
    load: () => import('./renderers/starburst').then((m) => m.create),
  },
  ribbons: {
    id: 'ribbons',
    tint: '#0d9488',
    load: () => import('./renderers/ribbons').then((m) => m.create),
  },
  confetti: {
    id: 'confetti',
    tint: '#be7c8a',
    load: () => import('./renderers/confetti').then((m) => m.create),
  },
  ripple: {
    id: 'ripple',
    tint: '#71717a',
    load: () => import('./renderers/ripple').then((m) => m.create),
  },
  forge: {
    id: 'forge',
    tint: '#c2410c',
    load: () => import('./renderers/forge').then((m) => m.create),
  },
  leaves: {
    id: 'leaves',
    tint: '#4d7c0f',
    load: () => import('./renderers/leaves').then((m) => m.create),
  },
  dragonfire: {
    id: 'dragonfire',
    tint: '#b91c1c',
    load: () => import('./renderers/dragonfire').then((m) => m.create),
  },
  rift: {
    id: 'rift',
    tint: '#6d28d9',
    load: () => import('./renderers/rift').then((m) => m.create),
  },
  gunsmoke: {
    id: 'gunsmoke',
    tint: '#92400e',
    load: () => import('./renderers/gunsmoke').then((m) => m.create),
  },
  splash: {
    id: 'splash',
    tint: '#1e5aa8',
    load: () => import('./renderers/splash').then((m) => m.create),
  },
  sandstorm: {
    id: 'sandstorm',
    tint: '#a16207',
    load: () => import('./renderers/sandstorm').then((m) => m.create),
  },
  glitch: {
    id: 'glitch',
    tint: '#be185d',
    load: () => import('./renderers/glitch').then((m) => m.create),
  },
  sigil: {
    id: 'sigil',
    tint: '#5b2a86',
    load: () => import('./renderers/sigil').then((m) => m.create),
  },
};

/** The palettes and skins known today, and their effects. Ids are matched case-insensitively. */
const BUILT_IN: Readonly<Record<string, EffectId>> = {
  // Palettes.
  graphite: 'shockwave',
  midnight: 'starburst',
  aurora: 'ribbons',
  porcelain: 'confetti',
  mono: 'ripple',
  // World skins.
  dwarf: 'forge',
  dwarven: 'forge',
  elven: 'leaves',
  elf: 'leaves',
  dragon: 'dragonfire',
  'cosmic-horror': 'rift',
  cosmic: 'rift',
  western: 'gunsmoke',
  ocean: 'splash',
  desert: 'sandstorm',
  cyberpunk: 'glitch',
  arcane: 'sigil',
};

const declared = new Map<string, EffectId>();

export function isEffectId(value: unknown): value is EffectId {
  return (EFFECT_IDS as readonly unknown[]).includes(value);
}

/** Lets a theme or skin registry name the effect that goes with one of its ids; it wins over the built-in table. */
export function declareEffect(themeId: string, effect: EffectId): void {
  if (!isEffectId(effect))
    throw new RangeError(`unknown effect ${String(effect)}`);
  declared.set(themeId.toLowerCase(), effect);
}

/** Forgets declared effects (tests). */
export function clearDeclaredEffects(): void {
  declared.clear();
}

function lookup(id: string | null | undefined): EffectId | undefined {
  if (!id) return undefined;
  const key = id.trim().toLowerCase();
  return declared.get(key) ?? BUILT_IN[key];
}

/** What `<html>` says about the look: the attributes themes and skins set. */
export interface LookAttributes {
  readonly pickEffect?: string | null;
  readonly skin?: string | null;
  readonly palette?: string | null;
}

/** The effect for a look: an explicit effect, else the skin's, else the palette's, else the default. */
export function resolveEffect(look: LookAttributes): EffectId {
  const explicit = look.pickEffect?.trim().toLowerCase();
  if (isEffectId(explicit)) return explicit;
  return lookup(look.skin) ?? lookup(look.palette) ?? DEFAULT_EFFECT;
}

/** The attributes on `<html>` that choose the effect; a MutationObserver watches exactly these. */
export const LOOK_ATTRIBUTES = [
  'data-pick-effect',
  'data-skin',
  'data-palette',
] as const;

/** Reads the look from an element (normally `document.documentElement`). */
export function lookOf(element: {
  getAttribute(name: string): string | null;
}): LookAttributes {
  return {
    pickEffect: element.getAttribute('data-pick-effect'),
    skin: element.getAttribute('data-skin'),
    palette: element.getAttribute('data-palette'),
  };
}

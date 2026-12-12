import { globSync } from 'node:fs';

// The logic every figure comes from: measured for coverage (vitest.config.mts) and mutated by Stryker (stryker.config.mjs).
// React components and hooks are left to the Playwright suite (e2e/).
export const LOGIC_INCLUDE = [
  'src/engine/**/*.ts',
  'src/storage/**/*.ts',
  'src/state/*.ts',
  'src/share/protocol.ts',
  'src/share/signal.ts',
  'src/lib/format.ts',
  // The languages: their registry and pre-paint pick, the lookup and filling of a string, and the plural forms.
  'src/i18n/{languages,translate,plural}.ts',
  'src/lib/id.ts',
  // Language, theme and look kept for the visit where the browser refuses site data.
  'src/lib/siteStorage.ts',
  'src/lib/appearance.ts',
  'src/lib/motion.ts',
  'src/lib/themes.ts',
  'src/lib/themeCss.ts',
  'src/lib/themeCheck.ts',
  'src/lib/worldSkins.ts',
  'src/lib/skinCss.ts',
  // A skin of one's own: its recipe and checks, the contrast guard, the file and QR codec, the image's downscale sums.
  'src/lib/{colourFit,skinColours,customSkin,skinCodec,imageFit}.ts',
  'src/lib/deepLink.ts',
  // What a number field's text stands for.
  'src/lib/numberText.ts',
  'src/lib/paletteQuery.ts',
  'src/lib/shortcuts.ts',
  'src/lib/toasts.ts',
  // How far a new roll's result scrolls into view.
  'src/lib/reveal.ts',
  'src/components/charts/scale.ts',
  'src/components/shell/nav.ts',
  'src/feedback/shake.ts',
  // The sound: its packs, the plan of a roll's impacts and cues, the synthesis, and the engine's scheduling; and the
  // words a roll is read aloud in.
  'src/feedback/{packs,plan,synth,sound,speech}.ts',
  // The 3D roll's pure parts: shapes, the orientation that shows a face, the plan, the motion, the skins, and the roll
  // clips' format, end card and tilt.
  'src/components/roll3d/{vec,shapes,orientation,plan,motion,mesh,skins,clip,endCard,tilt}.ts',
  'src/components/pick/selection.ts',
  'src/components/pick/machine.ts',
  'src/components/pick/announce.ts',
  'src/components/pick/colours.ts',
  // The stream overlay's message protocol and its address.
  'src/components/overlay/{protocol,options}.ts',
  // The game-night turn clock and the order a pick hands to it.
  'src/components/timer/{clock,order}.ts',
  'src/effects/**/*.ts',
  // Smart dice: the vendors' protocols and what a value means for a die of the app.
  'src/smartdice/{pixels,dice}.ts',
  // The camera reader: the picture's primitives, its regions, and the dice and pips found in them.
  'src/camera/{image,components,detect,roll}.ts',
];

export const LOGIC_EXCLUDE = ['src/**/use*.ts', '**/*.d.ts'];

// Vitest leaves test files out of coverage by itself; Stryker has to be told.
const TEST_FILES = ['**/*.test.ts'];

// One path per file, sorted, so MUTATION_SHARD splits the same list the same way on every runner.
export function mutationTargets(cwd = import.meta.dirname) {
  return globSync(LOGIC_INCLUDE, {
    cwd,
    exclude: [...LOGIC_EXCLUDE, ...TEST_FILES],
  }).sort();
}

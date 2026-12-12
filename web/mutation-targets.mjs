import { globSync } from 'node:fs';

// The logic every figure comes from: measured for coverage (vitest.config.mts) and mutated by Stryker (stryker.config.mjs).
// React components and hooks are left to the Playwright suite (e2e/).
export const LOGIC_INCLUDE = [
  'src/engine/**/*.ts',
  'src/storage/**/*.ts',
  'src/state/*.ts',
  'src/share/protocol.ts',
  'src/share/signal.ts',
  // The languages: their registry and pre-paint pick, the lookup and filling of a string, and the plural forms.
  'src/i18n/{languages,translate,plural}.ts',
  // The look: themes and world skins as data and as CSS, the contrast checks, the visitor's appearance, and a skin of
  // one's own with its colours, its file and QR codec and its image's downscale sums.
  'src/appearance/*.ts',
  // The opening without a flash, bytes as base64 and deflated, formatting, ids, the motion maths, links into the
  // app, the palette's query and shortcuts, toasts, what a number field's text stands for, how far a new roll's result
  // scrolls into view, and the language, theme and look kept for the visit where the browser refuses site data.
  'src/lib/{boot,bytes,format,id,motion,deepLink,paletteQuery,shortcuts,toasts,numberText,reveal,siteStorage}.ts',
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

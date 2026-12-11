import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { encodePng, renderScene } from './dice-scenes.mjs';

/**
 * Writes the camera reader's test set (src/camera/testset/): small synthetic photos of pip dice with their truth, and
 * the larger frame the end-to-end test feeds Chromium's fake camera. `node scripts/make-dice-images.mjs` makes the same
 * files every time: everything comes from the seeds below.
 */
const SET_SIZE = 32;
const out = join(import.meta.dirname, '..', 'src', 'camera', 'testset');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const truth = [];
for (let index = 0; index < SET_SIZE; index++) {
  const seed = 1000 + index;
  const scene = renderScene(seed, { count: 1 + (index % 6), withNoise: false });
  const file = `scene-${String(index + 1).padStart(2, '0')}.png`;
  writeFileSync(join(out, file), encodePng(scene));
  truth.push({ file, seed, ...scene.scheme, dice: scene.dice });
}
writeFileSync(join(out, 'truth.json'), JSON.stringify(truth, null, 2) + '\n');

// The end-to-end frame: three dice at the fake camera's 640×480 (Chromium adds no noise of its own).
const camera = renderScene(12, {
  width: 640,
  height: 480,
  count: 3,
  withNoise: false,
});
writeFileSync(
  join(import.meta.dirname, '..', 'e2e', 'camera-dice.png'),
  encodePng(camera),
);
console.log('e2e frame', camera.scheme, camera.dice);

// The cyberpunk world's table: a dark circuit board, a fine grid etched into it and its traces faintly alight in neon
// pink and cyan. It builds its own mesh, so three.js comes with it in this chunk (skins.ts registers it by a loader).

import {
  BoxGeometry,
  CanvasTexture,
  Color,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from 'three';

import type { SurfaceDefinition } from './skins';

/** The board's artwork repeats every this many world units, as the standard mat's grain does. */
const TILE = 4.5;
const THICKNESS = 0.1;
/** The canvas one tile is painted on, in pixels. */
const SIZE = 512;

/** The traces' light: the world's neon pink and cyan. */
const NEON = ['#ff2fa8', '#22b8cc'];

/** The eight directions a trace can run in, 45° apart, as steps on the grid. */
const DIRECTIONS = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
] as const;

interface Paint {
  readonly colour: Texture;
  readonly glow: Texture;
}

/** Painted once per board colour and kept: every throw reuses them, and the renderer leaves textures alone. */
const painted = new Map<string, Paint>();

function texture(canvas: HTMLCanvasElement, colour: boolean): Texture {
  const result = new CanvasTexture(canvas);
  if (colour) result.colorSpace = SRGBColorSpace;
  result.wrapS = result.wrapT = RepeatWrapping;
  return result;
}

/**
 * Two layers of one tile: the board (its colour, the etched grid, the traces in copper gone dark) and the light (black,
 * the traces and their pads in neon). Each trace is drawn at every neighbouring offset too, so the tile repeats with no
 * seam.
 */
function paint(colour: string): Paint {
  const known = painted.get(colour);
  if (known) return known;
  const board = document.createElement('canvas');
  const light = document.createElement('canvas');
  board.width = board.height = light.width = light.height = SIZE;
  const base = board.getContext('2d')!;
  const glow = light.getContext('2d')!;
  base.fillStyle = colour;
  base.fillRect(0, 0, SIZE, SIZE);
  glow.fillStyle = '#000000';
  glow.fillRect(0, 0, SIZE, SIZE);
  // The grid, a shade lighter than the board.
  const etch = `#${new Color(colour).lerp(new Color('#ffffff'), 0.06).getHexString()}`;
  base.strokeStyle = etch;
  base.lineWidth = 1;
  for (let line = 0; line < SIZE; line += 32) {
    base.beginPath();
    base.moveTo(line + 0.5, 0);
    base.lineTo(line + 0.5, SIZE);
    base.moveTo(0, line + 0.5);
    base.lineTo(SIZE, line + 0.5);
    base.stroke();
  }
  let seed = 41;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const dark = `#${new Color(colour).lerp(new Color('#3a4a5c'), 0.5).getHexString()}`;
  for (let trace = 0; trace < 22; trace++) {
    // Start on the grid, run straight, turn 45°, run on: a few legs, then a pad.
    const points: [number, number][] = [
      [Math.floor(random() * 16) * 32, Math.floor(random() * 16) * 32],
    ];
    let direction = Math.floor(random() * 4) * 2;
    for (let leg = 0; leg < 4; leg++) {
      const [x, y] = points[points.length - 1];
      const [dx, dy] = DIRECTIONS[direction];
      const length = (1 + Math.floor(random() * 3)) * 16;
      points.push([x + dx * length, y + dy * length]);
      direction = (direction + (random() < 0.5 ? 1 : 7)) % 8;
    }
    const neon = NEON[trace % NEON.length];
    const width = random() < 0.3 ? 3 : 1.6;
    for (const dx of [-SIZE, 0, SIZE])
      for (const dy of [-SIZE, 0, SIZE])
        for (const [context, stroke, alpha] of [
          [base, dark, 1],
          [glow, neon, 0.55],
        ] as const) {
          context.globalAlpha = alpha;
          context.strokeStyle = context.fillStyle = stroke;
          context.lineWidth = width;
          context.lineJoin = 'round';
          context.beginPath();
          points.forEach(([x, y], index) => {
            if (index === 0) context.moveTo(x + dx, y + dy);
            else context.lineTo(x + dx, y + dy);
          });
          context.stroke();
          const [x, y] = points[points.length - 1];
          context.beginPath();
          context.arc(x + dx, y + dy, width + 3, 0, Math.PI * 2);
          context.fill();
        }
  }
  base.globalAlpha = glow.globalAlpha = 1;
  const result = { colour: texture(board, true), glow: texture(light, false) };
  painted.set(colour, result);
  return result;
}

export const circuit: SurfaceDefinition = {
  id: 'circuit',
  look: (theme) => ({
    surface: 'circuit',
    colour: theme === 'light' ? '#2a2533' : '#120e18',
    roughness: 0.45,
    grain: 0,
    shadow: 1,
  }),
  create: ({ width, depth }, look) => {
    const { colour, glow } = paint(look.colour!);
    for (const map of [colour, glow])
      map.repeat.set(width / TILE, depth / TILE);
    const edge = new MeshStandardMaterial({
      color: look.colour,
      roughness: look.roughness,
      metalness: 0.6,
    });
    const top = new MeshStandardMaterial({
      map: colour,
      roughness: look.roughness,
      metalness: 0.25,
      emissive: new Color('#ffffff'),
      emissiveMap: glow,
      emissiveIntensity: 0.8,
    });
    // A box's faces in three.js order: ±x, ±y, ±z; the top is the third.
    const board = new Mesh(new BoxGeometry(width, THICKNESS, depth), [
      edge,
      edge,
      top,
      edge,
      edge,
      edge,
    ]);
    board.position.y = -THICKNESS / 2;
    board.receiveShadow = true;
    return board;
  },
};

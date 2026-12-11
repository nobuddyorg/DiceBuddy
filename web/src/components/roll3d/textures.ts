// The faces' artwork, painted on canvases: one atlas cell per face (mesh.ts maps them), in three layers –
// colour (body and ink), surface (transmission, roughness and metalness, as three.js reads them from r, g and b) and
// labels (white where the ink is: the landing glow and the engraving).

import { atlasLayout, CELL_FILL, type AtlasLayout } from './mesh';
import type { Body } from './plan';
import { faceOutline, labelRoom, polyhedron, type Polyhedron } from './shapes';
import type { LabelStyle, Motif, SkinLook } from './skins';

export interface FacePaint {
  readonly colour: HTMLCanvasElement;
  readonly surface: HTMLCanvasElement;
  readonly labels: HTMLCanvasElement;
}

/** Pip positions on a 3×3 grid (-1..1), per value. */
const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [
    [-1, 1],
    [1, -1],
  ],
  3: [
    [-1, 1],
    [0, 0],
    [1, -1],
  ],
  4: [
    [-1, 1],
    [1, 1],
    [-1, -1],
    [1, -1],
  ],
  5: [
    [-1, 1],
    [1, 1],
    [0, 0],
    [-1, -1],
    [1, -1],
  ],
  6: [
    [-1, 1],
    [1, 1],
    [-1, 0],
    [1, 0],
    [-1, -1],
    [1, -1],
  ],
};

/** The cell size in pixels: big faces get more, so every label is drawn at about the same sharpness. */
function cellSize(poly: Polyhedron): number {
  return poly.faces.length <= 8 ? 192 : 160;
}

interface Layer {
  readonly context: CanvasRenderingContext2D;
  /** Body and ink, as this layer paints them. */
  readonly body: string;
  readonly ink: (highlight: boolean) => string;
}

function canvas(layout: AtlasLayout, cell: number) {
  const element = document.createElement('canvas');
  element.width = layout.columns * cell;
  element.height = layout.rows * cell;
  return element;
}

/** Paints every layer of a body's faces. */
export function paintFaces(body: Body, look: SkinLook): FacePaint {
  const poly = polyhedron(body.shape);
  const layout = atlasLayout(poly.faces.length);
  const cell = cellSize(poly);
  const colour = canvas(layout, cell);
  const surface = canvas(layout, cell);
  const labels = canvas(layout, cell);
  const layers: Layer[] = [
    {
      context: colour.getContext('2d')!,
      body: look.body,
      ink: (highlight) => (highlight ? look.accent : look.ink),
    },
    {
      // r: transmission, g: roughness, b: metalness. Ink is opaque, matte paint, never metal.
      context: surface.getContext('2d')!,
      body: `rgb(255 ${Math.round(look.roughness * 255)} 255)`,
      ink: () => `rgb(0 ${Math.round(look.inkRoughness * 255)} 0)`,
    },
    {
      context: labels.getContext('2d')!,
      body: '#000000',
      ink: () => '#ffffff',
    },
  ];
  for (const layer of layers) {
    layer.context.fillStyle = layer.body;
    layer.context.fillRect(0, 0, colour.width, colour.height);
  }
  if (look.brushed)
    brush(layers[1].context, surface.width, surface.height, look.roughness);
  if (look.motif) paintMotif(layers[0].context, colour.width, cell, look.motif);
  poly.faces.forEach((face, index) => {
    const column = index % layout.columns;
    const row = Math.floor(index / layout.columns);
    const centre: [number, number] = [
      (column + 0.5) * cell,
      (row + 0.5) * cell,
    ];
    const half = (cell / 2) * CELL_FILL;
    const outline = faceOutline(poly, face);
    for (const layer of layers) {
      const context = layer.context;
      context.save();
      context.translate(centre[0], centre[1]);
      if (poly.vertexSlots) {
        // A d4 face carries the label of each of its corners, pointing at that corner.
        face.vertices.forEach((vertex, k) => {
          const [x, y] = outline[k];
          const slot = poly.vertexSlots![vertex];
          context.save();
          context.translate(x * half * 0.5, -y * half * 0.5);
          context.rotate(Math.atan2(x, y));
          text(
            context,
            body.labels[slot],
            half * 0.36,
            half * 0.4,
            layer.ink(body.highlight.includes(slot)),
            false,
            look.label,
          );
          context.restore();
        });
      } else if (body.pips) {
        pips(context, face.slot + 1, half * labelRoom(outline), layer);
      } else {
        const room = labelRoom(outline) * half;
        const slots = poly.faces.length;
        const mark =
          slots >= 10 &&
          (body.labels[face.slot] === '6' || body.labels[face.slot] === '9');
        text(
          context,
          body.labels[face.slot],
          room * (slots <= 6 ? 1.05 : 0.95),
          room * 1.6,
          layer.ink(body.highlight.includes(face.slot)),
          mark,
          look.label,
        );
      }
      context.restore();
    }
  });
  return { colour, surface, labels };
}

/** A label centred on the origin, at most `height` tall and `width` wide; 6 and 9 get a bar to tell them apart. */
function text(
  context: CanvasRenderingContext2D,
  label: string,
  height: number,
  width: number,
  colour: string,
  mark: boolean,
  style: LabelStyle,
) {
  const font = (px: number) =>
    `${style.fontWeight} ${px}px ${style.fontFamily}`;
  context.fillStyle = colour;
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';
  let size = height;
  context.font = font(size);
  let metrics = context.measureText(label);
  // Digits' cap height is about 0.72 of the font size; grow to the height asked for, then shrink to fit the width.
  const cap =
    metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent ||
    size * 0.72;
  size = (size * height) / cap;
  context.font = font(size);
  metrics = context.measureText(label);
  if (metrics.width > width) {
    size *= width / metrics.width;
    context.font = font(size);
    metrics = context.measureText(label);
  }
  const ascent = metrics.actualBoundingBoxAscent;
  const descent = metrics.actualBoundingBoxDescent;
  const baseline = (ascent - descent) / 2;
  context.fillText(label, 0, baseline);
  if (mark) {
    const barWidth = metrics.width * 0.7;
    context.fillRect(
      -barWidth / 2,
      baseline + size * 0.1,
      barWidth,
      size * 0.075,
    );
  }
}

/** The pips of a d6 face; the single pip is larger and in the accent, as on classic dice. */
function pips(
  context: CanvasRenderingContext2D,
  value: number,
  room: number,
  layer: Layer,
) {
  const spacing = room * 0.56;
  const one = value === 1;
  const radius = room * (one ? 0.3 : 0.17);
  context.fillStyle = layer.ink(one);
  for (const [x, y] of PIPS[value] ?? []) {
    context.beginPath();
    context.arc(x * spacing, -y * spacing, radius, 0, Math.PI * 2);
    context.fill();
  }
}

/** A repeatable stream of numbers in [0, 1): the same artwork on every paint. */
function seededRandom(start: number) {
  let seed = start;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/**
 * A world skin's motif, painted over the whole atlas under the labels: one continuous material, as if each die were cut
 * from the same block. `cell` sets the scale, so a d20's small faces show the same grain as a d6's.
 */
function paintMotif(
  context: CanvasRenderingContext2D,
  size: number,
  cell: number,
  motif: Motif,
) {
  const random = seededRandom(29);
  const height = context.canvas.height;
  context.save();
  context.strokeStyle = context.fillStyle = motif.colour;
  context.lineCap = 'round';
  switch (motif.kind) {
    case 'veins':
      // Mineral veins wandering across granite, and the speckle of its crystals.
      for (let i = 0; i < (size * height) / 2600; i++) {
        context.globalAlpha = 0.25 + random() * 0.35;
        context.fillRect(random() * size, random() * height, 1.5, 1.5);
      }
      for (let i = 0; i < (size / cell) * 5; i++) {
        let x = random() * size;
        let y = random() * height;
        context.globalAlpha = 0.35 + random() * 0.35;
        context.lineWidth = 0.6 + random() * 1.8;
        context.beginPath();
        context.moveTo(x, y);
        for (let step = 0; step < 6; step++) {
          x += (random() - 0.3) * cell * 0.35;
          y += (random() - 0.5) * cell * 0.35;
          context.lineTo(x, y);
        }
        context.stroke();
      }
      break;
    case 'pearl':
      // Soft clouds of colour that the sheen plays over: moonstone's adularescence.
      for (let i = 0; i < (size / cell) * 10; i++) {
        const x = random() * size;
        const y = random() * height;
        const r = cell * (0.25 + random() * 0.6);
        const glow = context.createRadialGradient(x, y, 0, x, y, r);
        glow.addColorStop(0, motif.colour);
        glow.addColorStop(1, 'transparent');
        context.globalAlpha = 0.35 + random() * 0.4;
        context.fillStyle = glow;
        context.fillRect(x - r, y - r, r * 2, r * 2);
      }
      break;
    case 'scales': {
      // Overlapping scales, row on offset row, each rim dark with a lighter belly.
      const r = cell / 9;
      context.lineWidth = Math.max(1, r * 0.16);
      for (let row = 0; row * r < height + r; row++)
        for (let x = (row % 2) * r - r; x < size + r; x += r * 2) {
          const y = row * r;
          context.globalAlpha = 0.85;
          context.beginPath();
          context.arc(x + r, y, r, 0, Math.PI);
          context.stroke();
          context.globalAlpha = 0.18;
          context.beginPath();
          context.arc(x + r, y + r * 0.1, r * 0.55, 0, Math.PI);
          context.fill();
        }
      break;
    }
    case 'swirl':
      // Dark currents curling through deep water.
      for (let i = 0; i < (size / cell) * 6; i++) {
        const x = random() * size;
        const y = random() * height;
        const turn = random() < 0.5 ? 1 : -1;
        context.globalAlpha = 0.3 + random() * 0.4;
        context.lineWidth = 1 + random() * 2.5;
        context.beginPath();
        for (let t = 0; t < 14; t += 0.25) {
          const radius = t * cell * 0.03;
          const px = x + Math.cos(t * turn) * radius;
          const py = y + Math.sin(t * turn) * radius;
          if (t === 0) context.moveTo(px, py);
          else context.lineTo(px, py);
        }
        context.stroke();
      }
      break;
    case 'grain':
      // Growth rings run along the board: long, gently waving lines of varying weight, and now and then a knot.
      for (let y = 0; y < height; y += 2 + random() * 5) {
        context.globalAlpha = 0.15 + random() * 0.45;
        context.lineWidth = 0.6 + random() * 1.6;
        const phase = random() * Math.PI * 2;
        const amplitude = 1 + random() * 3;
        context.beginPath();
        for (let x = 0; x <= size; x += 8) {
          const wave = y + Math.sin(x / (cell * 0.45) + phase) * amplitude;
          if (x === 0) context.moveTo(x, wave);
          else context.lineTo(x, wave);
        }
        context.stroke();
      }
      for (let i = 0; i < size / cell; i++) {
        const x = random() * size;
        const y = random() * height;
        context.globalAlpha = 0.5;
        context.lineWidth = 1.2;
        for (let ring = 1; ring < 4; ring++) {
          context.beginPath();
          context.ellipse(x, y, ring * 5, ring * 2.2, 0, 0, Math.PI * 2);
          context.stroke();
        }
      }
      break;
    case 'nacre':
      // Mother-of-pearl: thin layers lying in soft, broad waves, catching the light unevenly, over a few clouds of it.
      for (let i = 0; i < (size / cell) * 4; i++) {
        const x = random() * size;
        const y = random() * height;
        const r = cell * (0.3 + random() * 0.5);
        const glow = context.createRadialGradient(x, y, 0, x, y, r);
        glow.addColorStop(0, motif.colour);
        glow.addColorStop(1, 'transparent');
        context.globalAlpha = 0.25 + random() * 0.3;
        context.fillStyle = glow;
        context.fillRect(x - r, y - r, r * 2, r * 2);
      }
      for (let y = 0; y < height; y += 3 + random() * 6) {
        context.globalAlpha = 0.15 + random() * 0.45;
        context.lineWidth = 1 + random() * 2.5;
        const phase = random() * Math.PI * 2;
        const amplitude = cell * (0.03 + random() * 0.06);
        const length = cell * (0.5 + random() * 0.4);
        context.beginPath();
        for (let x = 0; x <= size; x += 6) {
          const wave = y + Math.sin(x / length + phase) * amplitude;
          if (x === 0) context.moveTo(x, wave);
          else context.lineTo(x, wave);
        }
        context.stroke();
      }
      break;
    case 'strata':
      // Sandstone: broad soft bands laid down layer on layer, gently tilted, and the speckle of its sand.
      for (let y = 0; y < height; y += cell * (0.08 + random() * 0.16)) {
        const band = cell * (0.03 + random() * 0.09);
        const tilt = (random() - 0.5) * 0.12;
        context.globalAlpha = 0.12 + random() * 0.3;
        context.beginPath();
        context.moveTo(0, y);
        context.lineTo(size, y + size * tilt);
        context.lineTo(size, y + size * tilt + band);
        context.lineTo(0, y + band);
        context.closePath();
        context.fill();
      }
      for (let i = 0; i < (size * height) / 900; i++) {
        context.globalAlpha = 0.2 + random() * 0.4;
        context.fillRect(random() * size, random() * height, 1.2, 1.2);
      }
      break;
    case 'circuit': {
      // Traces of a circuit board under the acrylic: straight runs that turn by 45°, each ending in a round pad.
      const grid = cell / 12;
      for (let i = 0; i < (size / cell) * 6; i++) {
        let x = Math.floor((random() * size) / grid) * grid;
        let y = Math.floor((random() * height) / grid) * grid;
        let angle = Math.floor(random() * 4) * (Math.PI / 2);
        context.globalAlpha = 0.45 + random() * 0.4;
        context.lineWidth = 1 + random() * 1.5;
        context.lineJoin = 'round';
        context.beginPath();
        context.moveTo(x, y);
        for (let leg = 0; leg < 4; leg++) {
          const length = grid * (1 + Math.floor(random() * 3));
          x += Math.round(Math.cos(angle)) * length;
          y += Math.round(Math.sin(angle)) * length;
          context.lineTo(x, y);
          angle += (random() < 0.5 ? 1 : -1) * (Math.PI / 4);
        }
        context.stroke();
        context.beginPath();
        context.arc(x, y, context.lineWidth + 1.5, 0, Math.PI * 2);
        context.fill();
      }
      break;
    }
    case 'crystal':
      // Facets of a cut gem: pale shards at every angle, a bright edge along one side of each, and a glint here and there.
      for (let i = 0; i < (size / cell) * 14; i++) {
        const x = random() * size;
        const y = random() * height;
        const r = cell * (0.08 + random() * 0.22);
        const turn = random() * Math.PI;
        context.globalAlpha = 0.18 + random() * 0.3;
        context.beginPath();
        context.moveTo(x + Math.cos(turn) * r, y + Math.sin(turn) * r);
        context.lineTo(
          x + Math.cos(turn + 2.3) * r * 0.6,
          y + Math.sin(turn + 2.3) * r * 0.6,
        );
        context.lineTo(
          x + Math.cos(turn + 3.9) * r * 0.8,
          y + Math.sin(turn + 3.9) * r * 0.8,
        );
        context.closePath();
        context.fill();
        context.globalAlpha = 0.5;
        context.lineWidth = 0.8;
        context.beginPath();
        context.moveTo(x + Math.cos(turn) * r, y + Math.sin(turn) * r);
        context.lineTo(
          x + Math.cos(turn + 2.3) * r * 0.6,
          y + Math.sin(turn + 2.3) * r * 0.6,
        );
        context.stroke();
      }
      for (let i = 0; i < (size / cell) * 6; i++) {
        context.globalAlpha = 0.5 + random() * 0.5;
        context.fillRect(random() * size, random() * height, 1.5, 1.5);
      }
      break;
  }
  context.restore();
}

/** Fine horizontal streaks of roughness, as left by brushing metal. */
function brush(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  roughness: number,
) {
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let y = 0; y < height; y++) {
    const value = roughness + (random() - 0.5) * 0.22;
    context.fillStyle = `rgb(255 ${Math.round(Math.min(Math.max(value, 0.05), 1) * 255)} 255)`;
    context.fillRect(0, y, width, 1);
  }
}

/** A soft round shadow, dark in the middle: what a die leaves on the table where it touches. */
export function paintContactShadow(): HTMLCanvasElement {
  const size = 128;
  const element = document.createElement('canvas');
  element.width = element.height = size;
  const context = element.getContext('2d')!;
  const gradient = context.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );
  gradient.addColorStop(0, 'rgba(0,0,0,0.85)');
  gradient.addColorStop(0.35, 'rgba(0,0,0,0.45)');
  gradient.addColorStop(0.7, 'rgba(0,0,0,0.1)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return element;
}

const tables = new Map<string, HTMLCanvasElement>();

/**
 * The table's surface: an even colour with a faint grain, and specks of starlight if it has `stars`. Painted once per
 * colour and kept: every throw reuses it.
 */
export function paintTable(
  colour: string,
  grain: number,
  stars?: string,
): HTMLCanvasElement {
  const key = `${colour} ${grain} ${stars}`;
  const painted = tables.get(key);
  if (painted) return painted;
  const size = 512;
  const element = document.createElement('canvas');
  element.width = element.height = size;
  tables.set(key, element);
  // The grain is written pixel by pixel: a canvas kept in memory, so reading it back does not stall the GPU.
  const context = element.getContext('2d', { willReadFrequently: true })!;
  context.fillStyle = colour;
  context.fillRect(0, 0, size, size);
  if (grain > 0) {
    const image = context.getImageData(0, 0, size, size);
    let seed = 11;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < image.data.length; i += 4) {
      const n = (random() - 0.5) * grain * 255;
      image.data[i] += n;
      image.data[i + 1] += n;
      image.data[i + 2] += n;
    }
    context.putImageData(image, 0, 0);
  }
  if (stars) paintStars(context, size, stars);
  return element;
}

/** A star chart's sky: many faint specks, and two constellations of brighter stars, each with a soft halo, joined up. */
function paintStars(
  context: CanvasRenderingContext2D,
  size: number,
  colour: string,
) {
  const random = seededRandom(43);
  context.save();
  context.fillStyle = context.strokeStyle = colour;
  for (let i = 0; i < 260; i++) {
    context.globalAlpha = 0.15 + random() * 0.45;
    const r = 0.5 + random() * 0.9;
    context.beginPath();
    context.arc(random() * size, random() * size, r, 0, Math.PI * 2);
    context.fill();
  }
  for (let constellation = 0; constellation < 2; constellation++) {
    let x = random() * size;
    let y = random() * size;
    context.globalAlpha = 0.28;
    context.lineWidth = 0.8;
    context.beginPath();
    context.moveTo(x, y);
    const points: [number, number][] = [[x, y]];
    for (let star = 0; star < 4; star++) {
      x += (random() - 0.5) * 90;
      y += (random() - 0.5) * 90;
      context.lineTo(x, y);
      points.push([x, y]);
    }
    context.stroke();
    for (const [px, py] of points) {
      context.globalAlpha = 0.25;
      context.beginPath();
      context.arc(px, py, 4, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 0.9;
      context.beginPath();
      context.arc(px, py, 1.6, 0, Math.PI * 2);
      context.fill();
    }
  }
  context.restore();
}

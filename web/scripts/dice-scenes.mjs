import { deflateSync } from 'node:zlib';

/**
 * Synthetic photos of pip d6 dice on a table, for measuring the camera reader (src/camera/detect.ts): rounded dice
 * at any rotation and several sizes, in a few colour schemes on contrasting surfaces, with a lighting gradient and
 * vignette, a soft shadow, a little blur and sensor noise. Everything comes from a seed, so the set can be made again.
 */

/** mulberry32: a small seeded generator, enough for scenes. */
export function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SURFACES = [
  { name: 'felt', colour: [38, 96, 62], grain: 6 },
  { name: 'wood', colour: [124, 84, 52], grain: 14 },
  { name: 'paper', colour: [228, 226, 218], grain: 3 },
  { name: 'mat', colour: [32, 32, 36], grain: 4 },
  { name: 'cloth', colour: [44, 62, 112], grain: 6 },
];

const DICE = [
  { name: 'white', face: [240, 238, 232], pip: [20, 20, 24] },
  { name: 'ivory', face: [232, 220, 190], pip: [40, 30, 28] },
  { name: 'red', face: [190, 30, 36], pip: [245, 245, 245] },
  { name: 'black', face: [26, 26, 30], pip: [240, 240, 240] },
  { name: 'blue', face: [36, 70, 180], pip: [250, 250, 250] },
  { name: 'green', face: [40, 140, 70], pip: [250, 240, 120] },
];

/** Pip centres on a face, in units of the face's side from its centre (the standard layout). */
const LAYOUT = {
  1: [[0, 0]],
  2: [
    [-1, -1],
    [1, 1],
  ],
  3: [
    [-1, -1],
    [0, 0],
    [1, 1],
  ],
  4: [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
  5: [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
  6: [
    [-1, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [1, 1],
  ],
};

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Signed distance to a rounded square of half-side h and corner radius r, at the origin. */
function roundedSquare(x, y, h, r) {
  const qx = Math.abs(x) - h + r;
  const qy = Math.abs(y) - h + r;
  return (
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
    Math.min(Math.max(qx, qy), 0) -
    r
  );
}

/**
 * One scene: `count` dice with random values, placed apart from one another, on a surface they contrast with. Returns
 * the RGBA pixels and the truth: every die's centre, side and value. `withNoise: false` leaves the sensor noise out
 * (its strength is still returned), for files that compress well and get their noise when they are read.
 */
export function renderScene(
  seed,
  { width = 320, height = 240, count, withNoise = true } = {},
) {
  const rand = random(seed);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const between = (a, b) => a + rand() * (b - a);
  const surface = pick(SURFACES);
  const scheme = pick(
    DICE.filter((die) => distance(die.face, surface.colour) > 90),
  );
  const n = count ?? 1 + Math.floor(rand() * 6);
  const scale = Math.min(width, height) / 240;
  const dice = [];
  for (let attempt = 0; dice.length < n && attempt < 500; attempt++) {
    const side = between(26, 60) * scale;
    const x = between(side, width - side);
    const y = between(side, height - side);
    if (dice.some((d) => Math.hypot(d.x - x, d.y - y) < (d.side + side) * 0.85))
      continue;
    dice.push({
      x,
      y,
      side,
      angle: rand() * Math.PI,
      value: 1 + Math.floor(rand() * 6),
      pipRadius: between(0.075, 0.11),
      spread: between(0.25, 0.29),
      tilt: [between(-0.15, 0.15), between(-0.15, 0.15)],
      // Seen a little from the side, a face is a touch shorter one way.
      squash: between(0.82, 1),
      // A glint of the lamp on the face, on some dice.
      glint:
        rand() < 0.4 ? [between(-0.3, 0.3), between(-0.3, 0.3)] : undefined,
    });
  }
  const light = {
    gx: between(-0.5, 0.5),
    gy: between(-0.5, 0.5),
    vignette: between(0, 0.5),
  };
  const shadow = { dx: between(0.04, 0.12), dy: between(0.06, 0.14) };
  const noise = between(2, 10);
  const blur = Math.floor(rand() * 4);
  const stripes = rand() * 10;

  const colourAt = (px, py) => {
    let colour = surface.colour.map(
      (c) =>
        c +
        surface.grain * Math.sin(py * 0.21 + stripes + Math.sin(px * 0.05) * 2),
    );
    for (const die of dice) {
      const cos = Math.cos(die.angle);
      const sin = Math.sin(die.angle);
      const sx = px - die.x - die.side * shadow.dx;
      const sy = py - die.y - die.side * shadow.dy;
      const shadowDistance = roundedSquare(
        sx * cos + sy * sin,
        -sx * sin + sy * cos,
        die.side / 2,
        die.side * 0.16,
      );
      const soft = Math.min(
        1,
        Math.max(0, 0.5 - shadowDistance / (die.side * 0.18)),
      );
      colour = colour.map((c) => c * (1 - 0.35 * soft));
    }
    for (const die of dice) {
      const cos = Math.cos(die.angle);
      const sin = Math.sin(die.angle);
      const dx = px - die.x;
      const dy = py - die.y;
      const u = dx * cos + dy * sin;
      const v = (-dx * sin + dy * cos) / die.squash;
      const edge = roundedSquare(u, v, die.side / 2, die.side * 0.16);
      if (edge > 0) continue;
      // The face, a touch shaded across and darker towards its rounded edge.
      const shade =
        1 +
        (die.tilt[0] * u + die.tilt[1] * v) / die.side -
        0.25 * Math.max(0, 1 + edge / (die.side * 0.08));
      colour = scheme.face.map((c) => c * shade);
      for (const [ox, oy] of LAYOUT[die.value]) {
        const d = Math.hypot(
          u - ox * die.spread * die.side,
          v - oy * die.spread * die.side,
        );
        if (d < die.pipRadius * die.side)
          colour = scheme.pip.map(
            (c) => c * (0.85 + 0.15 * (d / (die.pipRadius * die.side))),
          );
      }
      if (die.glint) {
        const g = Math.hypot(
          u / die.side - die.glint[0],
          v / die.side - die.glint[1],
        );
        const shine = Math.max(0, 1 - g / 0.18) * 0.6;
        colour = colour.map((c) => c + (255 - c) * shine);
      }
    }
    return colour;
  };

  // Three by three samples a pixel, so edges are smooth as a lens makes them.
  const rgb = new Float32Array(width * height * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const sum = [0, 0, 0];
      for (let sy = 0; sy < 3; sy++)
        for (let sx = 0; sx < 3; sx++) {
          const c = colourAt(x + (sx + 0.5) / 3, y + (sy + 0.5) / 3);
          sum[0] += c[0];
          sum[1] += c[1];
          sum[2] += c[2];
        }
      const nx = x / width - 0.5;
      const ny = y / height - 0.5;
      const gain =
        1 +
        light.gx * nx +
        light.gy * ny -
        light.vignette * (nx * nx + ny * ny) * 2;
      for (let c = 0; c < 3; c++)
        rgb[(y * width + x) * 3 + c] = (sum[c] / 9) * gain;
    }
  for (let pass = 0; pass < blur; pass++) boxBlur(rgb, width, height);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    for (let c = 0; c < 3; c++)
      data[i * 4 + c] =
        rgb[i * 3 + c] + (withNoise ? gaussian(rand) * noise : 0);
    data[i * 4 + 3] = 255;
  }
  return {
    width,
    height,
    data,
    dice: dice.map((d) => ({
      x: Math.round(d.x * 10) / 10,
      y: Math.round(d.y * 10) / 10,
      side: Math.round(d.side * 10) / 10,
      value: d.value,
    })),
    scheme: {
      surface: surface.name,
      colours: scheme.name,
      noise: Math.round(noise * 10) / 10,
      blur,
    },
  };
}

function gaussian(rand) {
  const u = Math.max(rand(), 1e-9);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

/** A 3×3 box blur, in place. */
function boxBlur(rgb, width, height) {
  const copy = rgb.slice();
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
            sum += copy[(yy * width + xx) * 3 + c];
            n++;
          }
        rgb[(y * width + x) * 3 + c] = sum / n;
      }
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** An 8-bit RGB PNG; each row takes the filter (of the five) that leaves the smallest sum, as encoders usually do. */
export function encodePng({ width, height, data }) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  const row = (y) => {
    const out = new Uint8Array(width * 3);
    for (let x = 0; x < width; x++)
      for (let c = 0; c < 3; c++)
        out[x * 3 + c] = data[(y * width + x) * 4 + c];
    return out;
  };
  let previous = new Uint8Array(width * 3);
  for (let y = 0; y < height; y++) {
    const current = row(y);
    let best;
    let bestSum = Infinity;
    for (let filter = 0; filter < 5; filter++) {
      const line = new Uint8Array(width * 3);
      let sum = 0;
      for (let i = 0; i < line.length; i++) {
        const a = i >= 3 ? current[i - 3] : 0;
        const b = previous[i];
        const c = i >= 3 ? previous[i - 3] : 0;
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const predictor = [
          0,
          a,
          b,
          (a + b) >> 1,
          pa <= pb && pa <= pc ? a : pb <= pc ? b : c,
        ][filter];
        line[i] = (current[i] - predictor) & 0xff;
        sum += line[i] < 128 ? line[i] : 256 - line[i];
      }
      if (sum < bestSum) {
        bestSum = sum;
        best = [filter, line];
      }
    }
    raw[y * (width * 3 + 1)] = best[0];
    raw.set(best[1], y * (width * 3 + 1) + 1);
    previous = current;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

import {
  depthInside,
  fillHoles,
  label,
  shape,
  type Region,
} from './components';
import {
  colourAt,
  colourDistance,
  fitQuadratic,
  histogram,
  median,
  otsu,
  surfaceAt,
  type Colour,
  type RgbaImage,
} from './image';

/**
 * Reading pip dice from a photo, with no model and nothing downloaded: the classical way.
 *
 * 1. The table: a smooth surface of colour (a quadratic per channel, fitted again and again to what is not dice), so a
 *    lamp to one side or dark corners do not matter.
 * 2. Dice: pixels far in colour from the table, split from it at Otsu's threshold. A die is a region roughly as long
 *    as it is wide and as full as a square, at any rotation.
 * 3. Pips: inside each die (its rounded edge left out), pixels far in colour from the die's own face, again split at
 *    Otsu's threshold. Light pips on dark dice and dark ones on light dice are found alike. Round regions of about the
 *    same size are pips; their count is the value.
 *
 * Every die gets a confidence from how square it is, how alike its pips are and whether a centre pip is where the
 * count says it should be. Dice should lie apart: touching ones are one region and are left out.
 */

export interface DetectedDie {
  /** The centre, in pixels of the image. */
  readonly x: number;
  readonly y: number;
  /** The die's side in pixels (the root of its area). */
  readonly side: number;
  readonly box: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  /** The pips counted; the value when it is 1 to 6. */
  readonly pips: number;
  readonly value: number | undefined;
  /** 0 to 1. */
  readonly confidence: number;
}

/** Sample every n-th pixel for the table fit: about 120 samples along the shorter side are plenty for a smooth surface. */
const FIT_SAMPLES = 120;
/** How often the table is fitted again to what the last fit called table. */
const FIT_ROUNDS = 3;
/** The least colour distance that can make a die: below it, even the best split is the table's own grain. */
const MIN_DIE_CONTRAST = 28;
/** The least colour distance from the face that can make a pip. */
const MIN_PIP_CONTRAST = 40;
/** A die smaller than this many pixels a side cannot show its pips. */
export const MIN_SIDE = 14;
/** A die covers at most this share of the picture. */
const MAX_SHARE = 0.25;
/** A die is at most this much longer than wide (as the square root of its axes' ratio) … */
const MAX_ELONGATION = 1.5;
/** … and its compactness lies this close to a square's 1 (a rounded square is about 1.02, a disc 1.05). */
const MAX_COMPACTNESS_GAP = 0.25;
/** The rounded, often shaded rim of a die, left out when looking for pips: this share of its side. */
const RIM = 0.07;
/** A pip covers this share of the die's face … */
const PIP_SHARE = [0.004, 0.12] as const;
/** … and has an area within these factors of the dice's median pip. */
const PIP_SPREAD = [0.4, 2.5] as const;
/** A pip is round: as long as wide within this factor, and filling this much of its box (π/4 for a disc). */
const PIP_ASPECT = 2;
const PIP_FILL = 0.4;
/** The share of a face's inner pixels below the pips' colour strength: the top 1 % lie inside pips. */
const PEAK = 0.99;
/** A candidate whose strength is below this share of the strongest pips' is a glint, not a pip. */
const GLINT = 0.75;
/** A pip this many times the typical one in area, and as many times longer than wide, is two run together. */
const MERGED = 1.6;
/** A pip this close to the centre (as a share of the side) is the centre pip of an odd value. */
const CENTRE = 0.12;

/** Finds the dice in a picture and reads their pips; left to right. */
export function detectDice(image: RgbaImage): DetectedDie[] {
  const { width, height } = image;
  const table = tableColour(image);
  const distance = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const x = i % width;
    distance[i] = colourDistance(colourAt(image, i), table(x, (i - x) / width));
  }
  const split = Math.max(MIN_DIE_CONTRAST, otsu(histogram(distance)));
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) mask[i] = distance[i] > split ? 1 : 0;
  const { labels, regions } = label(mask, width, height);
  return regions
    .filter(
      (region) =>
        region.minX > 0 &&
        region.minY > 0 &&
        region.maxX < width - 1 &&
        region.maxY < height - 1,
    )
    .map((region) => readDie(image, labels, region))
    .filter((die): die is DetectedDie => die !== undefined)
    .sort((a, b) => a.x - b.x);
}

/**
 * The table's colour at every point: per channel a quadratic surface over the picture, fitted to samples, then again
 * to those the fit calls table (within Otsu's split of the distances), so the dice no longer pull it.
 */
export function tableColour(
  image: RgbaImage,
): (x: number, y: number) => Colour {
  const { width, height } = image;
  const step = Math.max(1, Math.floor(Math.min(width, height) / FIT_SAMPLES));
  const scale = (value: number, size: number) => (2 * value) / size - 1;
  const xs: number[] = [];
  const ys: number[] = [];
  const colours: Colour[] = [];
  for (let y = 0; y < height; y += step)
    for (let x = 0; x < width; x += step) {
      xs.push(scale(x, width));
      ys.push(scale(y, height));
      colours.push(colourAt(image, y * width + x));
    }
  let inliers = xs.map((_, i) => i);
  // Until a fit succeeds (a picture too small to fit one), the table is flat: the median colour.
  let surfaces = [0, 1, 2].map((channel) => [
    median(colours.map((colour) => colour[channel])),
    0,
    0,
    0,
    0,
    0,
  ]);
  for (let round = 0; round < FIT_ROUNDS; round++) {
    const fitted = [0, 1, 2].map((channel) =>
      fitQuadratic(
        inliers.map((i) => xs[i]),
        inliers.map((i) => ys[i]),
        inliers.map((i) => colours[i][channel]),
      ),
    );
    // Too few table samples left to fit (a tiny picture): keep the last fit.
    if (fitted.some((surface) => surface === undefined)) break;
    surfaces = fitted as number[][];
    const distances = colours.map((colour, i) =>
      colourDistance(colour, [
        surfaceAt(surfaces[0], xs[i], ys[i]),
        surfaceAt(surfaces[1], xs[i], ys[i]),
        surfaceAt(surfaces[2], xs[i], ys[i]),
      ]),
    );
    const split = Math.max(MIN_DIE_CONTRAST, otsu(histogram(distances)));
    inliers = inliers.filter((i) => distances[i] <= split);
  }
  return (x, y) => {
    const sx = scale(x, width);
    const sy = scale(y, height);
    return [
      surfaceAt(surfaces[0], sx, sy),
      surfaceAt(surfaces[1], sx, sy),
      surfaceAt(surfaces[2], sx, sy),
    ];
  };
}

/** A region read as a die: undefined when it is no die's shape or size, or shows no pip. */
export function readDie(
  image: RgbaImage,
  labels: Int32Array,
  region: Region,
): DetectedDie | undefined {
  const { width } = image;
  // The region alone, in its box with a margin of one, its holes (the pips) filled.
  const boxWidth = region.maxX - region.minX + 3;
  const boxHeight = region.maxY - region.minY + 3;
  const toImage = (i: number) => {
    const x = i % boxWidth;
    const y = (i - x) / boxWidth;
    return (y + region.minY - 1) * width + x + region.minX - 1;
  };
  const own = new Uint8Array(boxWidth * boxHeight);
  for (let i = 0; i < own.length; i++) {
    const x = i % boxWidth;
    const y = (i - x) / boxWidth;
    const inside = x > 0 && y > 0 && x < boxWidth - 1 && y < boxHeight - 1;
    own[i] = inside && labels[toImage(i)] === region.label ? 1 : 0;
  }
  const filled = fillHoles(own, boxWidth, boxHeight);
  const body = label(filled, boxWidth, boxHeight).regions[0];
  const side = Math.sqrt(body.area);
  if (side < MIN_SIDE || body.area > MAX_SHARE * image.width * image.height)
    return undefined;
  const outline = shape(body);
  if (
    outline.elongation > MAX_ELONGATION ||
    Math.abs(outline.compactness - 1) > MAX_COMPACTNESS_GAP
  )
    return undefined;

  // The face's colour: the median of the die's own pixels away from its rim.
  const depth = depthInside(filled, boxWidth, boxHeight);
  const rim = Math.max(1, Math.round(side * RIM));
  const faceIndexes: number[] = [];
  const innerIndexes: number[] = [];
  for (let i = 0; i < filled.length; i++) {
    if (depth[i] <= rim) continue;
    innerIndexes.push(i);
    if (own[i]) faceIndexes.push(i);
  }
  const face: Colour = [0, 1, 2].map((channel) =>
    median(faceIndexes.map((i) => image.data[toImage(i) * 4 + channel])),
  ) as unknown as Colour;
  const fromFace = new Float32Array(filled.length);
  for (const i of innerIndexes)
    fromFace[i] = colourDistance(colourAt(image, toImage(i)), face);
  // Halfway to the pips' own colour: the strongest pixels (a single pip covers a few per cent of a face) say how far
  // from the face they are, and a cut at half keeps pips that a little blur brought close apart.
  const sorted = innerIndexes.map((i) => fromFace[i]).sort((a, b) => a - b);
  const peak = sorted[Math.floor(sorted.length * PEAK)];
  const split = Math.max(MIN_PIP_CONTRAST, peak / 2);
  const pipMask = new Uint8Array(filled.length);
  for (const i of innerIndexes) pipMask[i] = fromFace[i] > split ? 1 : 0;

  // Each candidate's strength: how far its pixels are from the face on average. A glint of light on the face is a
  // soft spot, weaker than the pips; the pips of a die are all alike.
  const found = label(pipMask, boxWidth, boxHeight);
  const strength = new Float64Array(found.regions.length + 1);
  for (const i of innerIndexes) strength[found.labels[i]] += fromFace[i];
  const shaped = found.regions.filter((pip) => isPip(pip, body.area));
  const strongest = median(shaped.map((pip) => strength[pip.label] / pip.area));
  const candidates = shaped.filter(
    (pip) => strength[pip.label] / pip.area >= GLINT * strongest,
  );
  const typical = median(candidates.map((pip) => pip.area));
  const pips = candidates.filter(
    (pip) =>
      pip.area >= PIP_SPREAD[0] * typical &&
      pip.area <= PIP_SPREAD[1] * typical,
  );
  if (pips.length === 0) return undefined;

  // Two pips that the blur ran together: twice the size and twice as long as wide.
  const count = pips.reduce(
    (sum, pip) =>
      sum +
      (pip.area >= MERGED * typical && shape(pip).elongation >= MERGED ? 2 : 1),
    0,
  );
  const centres = pips.map(shape);
  const hasCentre = centres.some(
    (pip) =>
      Math.hypot(pip.cx - outline.cx, pip.cy - outline.cy) < CENTRE * side,
  );
  return {
    x: outline.cx + region.minX - 1,
    y: outline.cy + region.minY - 1,
    side,
    box: {
      x: region.minX,
      y: region.minY,
      width: region.maxX - region.minX + 1,
      height: region.maxY - region.minY + 1,
    },
    pips: count,
    value: count <= 6 ? count : undefined,
    confidence: confidence({
      count,
      elongation: outline.elongation,
      compactness: outline.compactness,
      areas: pips.map((pip) => pip.area),
      hasCentre,
    }),
  };
}

/** Whether a region inside a die is shaped and sized like a pip. */
export function isPip(pip: Region, dieArea: number): boolean {
  const width = pip.maxX - pip.minX + 1;
  const height = pip.maxY - pip.minY + 1;
  return (
    pip.area >= PIP_SHARE[0] * dieArea &&
    pip.area <= PIP_SHARE[1] * dieArea &&
    Math.max(width, height) <= PIP_ASPECT * Math.min(width, height) &&
    pip.area >= PIP_FILL * width * height
  );
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * How sure a reading is, 0 to 1: none for a count that is no d6 face; less for an outline far from square, pips of
 * unlike sizes, or a centre pip where the count says none should be (or none where one should).
 */
export function confidence({
  count,
  elongation,
  compactness,
  areas,
  hasCentre,
}: {
  count: number;
  elongation: number;
  compactness: number;
  areas: readonly number[];
  hasCentre: boolean;
}): number {
  if (count < 1 || count > 6) return 0;
  const mean = areas.reduce((sum, area) => sum + area, 0) / areas.length;
  const deviation = Math.sqrt(
    areas.reduce((sum, area) => sum + (area - mean) ** 2, 0) / areas.length,
  );
  const square =
    clamp01(1 - (elongation - 1) / (MAX_ELONGATION - 1)) *
    clamp01(1 - Math.abs(compactness - 1) / MAX_COMPACTNESS_GAP);
  const alike = clamp01(1 - deviation / mean / 0.6);
  const layout = hasCentre === (count % 2 === 1) ? 1 : 0.5;
  return Math.round(Math.sqrt(square) * alike * layout * 100) / 100;
}

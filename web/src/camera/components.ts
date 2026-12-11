/** A connected group of set pixels in a mask, with what its shape is worked out from. */
export interface Region {
  readonly label: number;
  readonly area: number;
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly sumX: number;
  readonly sumY: number;
  readonly sumXX: number;
  readonly sumYY: number;
  readonly sumXY: number;
}

export interface Labelling {
  /** Per pixel the label of its region from 1, 0 for pixels not set. */
  readonly labels: Int32Array;
  readonly regions: readonly Region[];
}

/** The eight neighbours of a pixel. */
const NEIGHBOURS = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
] as const;

/** Labels the 8-connected regions of the set (non-zero) pixels of a mask, in the order they are met row by row. */
export function label(
  mask: Uint8Array,
  width: number,
  height: number,
): Labelling {
  const labels = new Int32Array(width * height);
  const regions: Region[] = [];
  const stack: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || labels[start]) continue;
    const id = regions.length + 1;
    let area = 0;
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    let sumX = 0;
    let sumY = 0;
    let sumXX = 0;
    let sumYY = 0;
    let sumXY = 0;
    labels[start] = id;
    stack.push(start);
    while (stack.length > 0) {
      const index = stack.pop() as number;
      const x = index % width;
      const y = (index - x) / width;
      area++;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
      sumX += x;
      sumY += y;
      sumXX += x * x;
      sumYY += y * y;
      sumXY += x * y;
      for (const [dx, dy] of NEIGHBOURS) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const next = ny * width + nx;
        if (mask[next] && !labels[next]) {
          labels[next] = id;
          stack.push(next);
        }
      }
    }
    regions.push({
      label: id,
      area,
      minX,
      minY,
      maxX,
      maxY,
      sumX,
      sumY,
      sumXX,
      sumYY,
      sumXY,
    });
  }
  return { labels, regions };
}

export interface Shape {
  readonly cx: number;
  readonly cy: number;
  /** The ratio of the longest to the shortest axis: 1 for a square or a circle at any angle, 2 for two squares side by side. */
  readonly elongation: number;
  /**
   * The area against that of a square with the same spread: 1 for a square at any angle (π/3 for a circle); an L, a
   * ring or a scatter of pixels is far from it.
   */
  readonly compactness: number;
}

/** The centre and the two shape figures of a region, from its second moments. */
export function shape(region: Region): Shape {
  const cx = region.sumX / region.area;
  const cy = region.sumY / region.area;
  // A pixel is a unit square: its own spread (1/12 each way) is added, so a single pixel is a square too.
  const xx = region.sumXX / region.area - cx * cx + 1 / 12;
  const yy = region.sumYY / region.area - cy * cy + 1 / 12;
  const xy = region.sumXY / region.area - cx * cy;
  const mean = (xx + yy) / 2;
  const spread = Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy);
  const major = mean + spread;
  const minor = mean - spread;
  return {
    cx,
    cy,
    elongation: Math.sqrt(major / minor),
    compactness: region.area / (12 * Math.sqrt(major * minor)),
  };
}

/**
 * For every set pixel, how many steps (in any of eight directions) it lies inside the mask: 1 at its edge, more
 * further in; the frame of the image counts as outside. 0 for pixels not set.
 */
export function depthInside(
  mask: Uint8Array,
  width: number,
  height: number,
): Uint16Array {
  const depth = new Uint16Array(width * height);
  const big = width + height;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!mask[i]) continue;
      const up = y > 0 ? depth[i - width] : 0;
      const left = x > 0 ? depth[i - 1] : 0;
      const upLeft = x > 0 && y > 0 ? depth[i - width - 1] : 0;
      const upRight = x < width - 1 && y > 0 ? depth[i - width + 1] : 0;
      depth[i] = Math.min(big, up + 1, left + 1, upLeft + 1, upRight + 1);
    }
  for (let y = height - 1; y >= 0; y--)
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x;
      if (!mask[i]) continue;
      const down = y < height - 1 ? depth[i + width] : 0;
      const right = x < width - 1 ? depth[i + 1] : 0;
      const downRight =
        x < width - 1 && y < height - 1 ? depth[i + width + 1] : 0;
      const downLeft = x > 0 && y < height - 1 ? depth[i + width - 1] : 0;
      depth[i] = Math.min(
        depth[i],
        down + 1,
        right + 1,
        downRight + 1,
        downLeft + 1,
      );
    }
  return depth;
}

/**
 * The mask with its holes filled: every pixel not set that cannot reach the frame through other unset pixels (4-way)
 * is set. The pips of a die are holes in its outline.
 */
export function fillHoles(
  mask: Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const outside = new Uint8Array(width * height);
  const stack: number[] = [];
  const reach = (index: number) => {
    if (!mask[index] && !outside[index]) {
      outside[index] = 1;
      stack.push(index);
    }
  };
  for (let x = 0; x < width; x++) {
    reach(x);
    reach((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    reach(y * width);
    reach(y * width + width - 1);
  }
  while (stack.length > 0) {
    const index = stack.pop() as number;
    const x = index % width;
    if (x > 0) reach(index - 1);
    if (x < width - 1) reach(index + 1);
    if (index >= width) reach(index - width);
    if (index < (height - 1) * width) reach(index + width);
  }
  return outside.map((out) => 1 - out);
}

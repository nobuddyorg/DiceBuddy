/** A linear map from a data range onto a pixel range; a degenerate range maps to the middle. */
export function linearScale(
  domain: readonly [number, number],
  range: readonly [number, number],
): (value: number) => number {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  if (d1 === d0) return () => (r0 + r1) / 2;
  return (value) => r0 + ((value - d0) / (d1 - d0)) * (r1 - r0);
}

/** About `count` round tick values (1, 2 or 5 × 10ⁿ apart) covering [min, max]. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (min === max) return [min];
  const rough = (max - min) / Math.max(1, count);
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalized = rough / magnitude;
  const step =
    (normalized < 1.5 ? 1 : normalized < 3 ? 2 : normalized < 7 ? 5 : 10) *
    magnitude;
  // Counted in whole steps, a bounded number of them: a step below the numbers' precision would never move on.
  const first = Math.ceil(min / step);
  const last = Math.floor(max / step + 1e-9);
  const ticks: number[] = [];
  // Stryker disable next-line EqualityOperator: a step from count yields at most count + 2 ticks, so the cap of 4·count + 1 only stops a step below the precision, where < and <= agree.
  for (let offset = 0; offset <= count * 4; offset++) {
    const index = first + offset;
    if (index > last) break;
    const value = Number((index * step).toPrecision(12));
    if (ticks.at(-1) !== value) ticks.push(value);
  }
  return ticks.length > 0 ? ticks : [min];
}

/** The extent of all values, padded so lines do not touch the frame; always includes `include` (e.g. zero). */
export function extent(
  values: readonly number[],
  // Stryker disable next-line ArrayDeclaration: a default holding anything but finite numbers is filtered out below.
  include: readonly number[] = [],
  padding = 0.05,
): [number, number] {
  const all = [...values, ...include].filter(Number.isFinite);
  if (all.length === 0) return [0, 1];
  let min = Math.min(...all);
  let max = Math.max(...all);
  // Equal to within the precision of a 64-bit number, so no scale can tell them apart: widened like a single value.
  if (max - min <= Math.abs(max) * 1e-12) {
    min -= 1;
    max += 1;
  }
  const pad = (max - min) * padding;
  return [min - pad, max + pad];
}

/** Which of the sorted `positions` is nearest to `target`. */
export function nearestIndex(
  positions: readonly number[],
  target: number,
): number {
  let best = 0;
  positions.forEach((position, index) => {
    if (Math.abs(position - target) < Math.abs(positions[best] - target))
      best = index;
  });
  return best;
}

/** Series styles: colour, dash and marker, so lines are told apart without relying on colour. */
export const SERIES_STYLES = [
  { colour: 'var(--series-1)', dash: '', marker: 'circle' },
  { colour: 'var(--series-2)', dash: '7 4', marker: 'square' },
  { colour: 'var(--series-3)', dash: '2 3', marker: 'triangle' },
  { colour: 'var(--series-4)', dash: '9 3 2 3', marker: 'diamond' },
  { colour: 'var(--series-5)', dash: '4 2', marker: 'cross' },
  { colour: 'var(--series-6)', dash: '1 2', marker: 'plus' },
] as const;

export type Marker = (typeof SERIES_STYLES)[number]['marker'];

export function seriesStyle(index: number) {
  return SERIES_STYLES[index % SERIES_STYLES.length];
}

/** A chart's height for the width it is drawn at: half as tall as wide, but never taller than `max` nor below `min`. */
export function chartHeight(width: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, width / 2)));
}

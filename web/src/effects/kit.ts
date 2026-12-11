// Small shared pieces of the firing effects: colours, easing, particles and a glow.

/** `#rgb` or `#rrggbb` as `rgba(…)` with the given alpha; anything else is passed through unchanged. */
export function rgba(colour: string, alpha: number): string {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(colour)?.[1];
  if (!hex) return colour;
  const full =
    hex.length === 3
      ? hex
          .split('')
          .map((digit) => digit + digit)
          .join('')
      : hex;
  const value = Number.parseInt(full, 16);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${a.toFixed(3)})`;
}

export const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
export const easeOutCubic = (t: number) => 1 - (1 - clamp01(t)) ** 3;
export const easeOutQuad = (t: number) => 1 - (1 - clamp01(t)) ** 2;
export const easeInQuad = (t: number) => clamp01(t) ** 2;

/** The size effects scale with: the shorter side of the stage. */
export const unit = (size: { width: number; height: number }) =>
  Math.min(size.width, size.height);

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds lived and to live. */
  age: number;
  life: number;
  size: number;
  colour: string;
  /** Free slots for an effect's own use: rotation, spin, a phase… */
  angle: number;
  spin: number;
  /** Where it was a frame ago, for streaks. */
  px: number;
  py: number;
}

export function particle(
  init: Partial<Particle> & Pick<Particle, 'x' | 'y' | 'life'>,
): Particle {
  return {
    vx: 0,
    vy: 0,
    age: 0,
    size: 2,
    colour: '#ffffff',
    angle: 0,
    spin: 0,
    ...init,
    px: init.x,
    py: init.y,
  };
}

/** Moves every particle on by `dt` and drops the spent ones, in place; returns the list. */
export function step(
  list: Particle[],
  dt: number,
  { gravity = 0, drag = 0 }: { gravity?: number; drag?: number } = {},
): Particle[] {
  const keep = Math.exp(-drag * dt);
  let write = 0;
  for (const p of list) {
    p.age += dt;
    if (p.age >= p.life) continue;
    p.px = p.x;
    p.py = p.y;
    p.vx *= keep;
    p.vy = p.vy * keep + gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.angle += p.spin * dt;
    list[write++] = p;
  }
  list.length = write;
  return list;
}

const SPRITE_SIZE = 128;
const sprites = new Map<string, OffscreenCanvas>();

/** The glow of one colour, drawn once into a small offscreen canvas; undefined where there is none (tests). */
function sprite(colour: string): OffscreenCanvas | undefined {
  if (typeof OffscreenCanvas === 'undefined') return undefined;
  let canvas = sprites.get(colour);
  if (!canvas) {
    canvas = new OffscreenCanvas(SPRITE_SIZE, SPRITE_SIZE);
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    const half = SPRITE_SIZE / 2;
    paintGlow(ctx, half, half, half, colour, 1);
    sprites.set(colour, canvas);
  }
  return canvas;
}

function paintGlow(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  colour: string,
  alpha: number,
): void {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, rgba(colour, alpha));
  gradient.addColorStop(0.35, rgba(colour, alpha * 0.45));
  gradient.addColorStop(1, rgba(colour, 0));
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * A soft round glow: bright in the middle, gone at `radius`. Stamped from a cached sprite, so hundreds of glowing
 * particles cost a drawImage each, not a new gradient each.
 */
export function glow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  colour: string,
  alpha: number,
): void {
  if (radius <= 0 || alpha <= 0) return;
  const image = sprite(colour);
  if (!image) {
    paintGlow(ctx, x, y, radius, colour, alpha);
    return;
  }
  const previous = ctx.globalAlpha;
  ctx.globalAlpha = previous * Math.min(1, alpha);
  ctx.drawImage(image, x - radius, y - radius, radius * 2, radius * 2);
  ctx.globalAlpha = previous;
}

/** A ring of the given radius and width. */
export function ring(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  width: number,
  colour: string,
  alpha: number,
): void {
  if (radius <= 0 || width <= 0 || alpha <= 0) return;
  ctx.strokeStyle = rgba(colour, alpha);
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.stroke();
}

/** A streak from where a particle was to where it is, stretched by `length` for speed. */
export function streak(
  ctx: CanvasRenderingContext2D,
  p: Particle,
  length: number,
  width: number,
  alpha: number,
): void {
  const dx = p.x - p.px;
  const dy = p.y - p.py;
  ctx.strokeStyle = rgba(p.colour, alpha);
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(p.x - dx * length, p.y - dy * length);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();
}

/** One of `items`, by `random`. */
export function pick<T>(items: readonly T[], random: () => number): T {
  return items[Math.floor(random() * items.length) % items.length];
}

/** A value in [low, high). */
export const between = (random: () => number, low: number, high: number) =>
  low + random() * (high - low);

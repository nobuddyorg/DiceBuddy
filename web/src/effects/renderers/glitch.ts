import {
  between,
  easeOutCubic,
  glow,
  particle,
  ring,
  rgba,
  step,
  unit,
  type Particle,
} from '../kit';
import type { Burst, EffectFactory } from '../types';

// Cyberpunk: a neon flash that tears the picture – the ring split into magenta and cyan, bands of the screen slipping
// sideways and settling back – then a spray of square pixels fading out. One flash only, and the bands move in steps
// of an eighth of a second: a glitch, never a strobe.

const NEON = ['#ff2fa8', '#22e4ff', '#f5f3ff'];

/** A band of the screen torn loose: where it sits from the burst, its size, how far it slips, its colour. */
interface Tear {
  readonly y: number;
  readonly height: number;
  readonly width: number;
  readonly shift: number;
  readonly colour: string;
}

interface Glitch {
  readonly burst: Burst;
  readonly reach: number;
  readonly tears: readonly Tear[];
  t: number;
}

export const create: EffectFactory = (random) => {
  const glitches: Glitch[] = [];
  let pixels: Particle[] = [];
  return {
    fire(burst, size) {
      const reach = unit(size) * (0.3 + 0.35 * burst.power);
      glitches.push({
        burst,
        reach,
        tears: Array.from(
          { length: 4 + Math.round(4 * burst.power) },
          (_, index) => ({
            y: between(random, -0.8, 0.8) * reach,
            height: between(random, 3, 14),
            width: reach * between(random, 0.8, 2.2),
            shift: between(random, -0.4, 0.4) * reach,
            colour: NEON[index % 2],
          }),
        ),
        t: 0,
      });
      for (let index = 0; index < 36 * burst.power + 8; index++) {
        const angle = between(random, 0, Math.PI * 2);
        const speed = reach * between(random, 0.6, 2.4);
        pixels.push(
          particle({
            x: burst.x,
            y: burst.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: between(random, 1, 1.8),
            size: between(random, 2, 6),
            colour: NEON[index % NEON.length],
          }),
        );
      }
    },
    draw(ctx, dt) {
      ctx.globalCompositeOperation = 'lighter';
      for (const glitch of glitches) {
        glitch.t += dt;
        const { x, y, colour } = glitch.burst;
        // The flash: one soft burst of the winner's colour, gone in a quarter of a second.
        const flash = 1 - glitch.t / 0.25;
        glow(ctx, x, y, glitch.reach * 1.3, colour, 0.7 * flash);
        // The ring, split: magenta to one side, cyan to the other, closing up as it spreads.
        const spread = glitch.t / 0.9;
        const radius = glitch.reach * (0.25 + 1.3 * easeOutCubic(spread));
        const split = glitch.reach * 0.06 * (1 - spread);
        ring(ctx, x - split, y, radius, 2.5, NEON[0], 1 - spread);
        ring(ctx, x + split, y, radius, 2.5, NEON[1], 1 - spread);
        ring(ctx, x, y, radius, 1.2, colour, 1 - spread);
        // The torn bands, slipping to and fro eight times a second and settling as they fade.
        const tear = glitch.t / 0.7;
        // Stryker disable next-line EqualityOperator: a frame lands exactly on 0.7 s only by chance, and the bands have no alpha left then.
        if (tear < 1) {
          const tick = Math.floor(glitch.t * 8);
          glitch.tears.forEach((band, index) => {
            const sway =
              band.shift * (1 - tear) * (tick % 2 === index % 2 ? 1 : -0.5);
            ctx.fillStyle = rgba(band.colour, 0.45 * (1 - tear));
            ctx.fillRect(
              x - band.width / 2 + sway,
              y + band.y,
              band.width,
              band.height,
            );
          });
        }
      }
      for (let index = glitches.length - 1; index >= 0; index--)
        // Stryker disable next-line EqualityOperator: a frame lands exactly on 0.9 s only by chance, and the rings have no alpha left then.
        if (glitches[index].t > 0.9) glitches.splice(index, 1);
      pixels = step(pixels, dt, { drag: 2.5 });
      for (const pixel of pixels) {
        ctx.fillStyle = rgba(pixel.colour, 1 - pixel.age / pixel.life);
        // Square and on whole pixels: a fragment of a screen, not a spark.
        ctx.fillRect(
          Math.round(pixel.x),
          Math.round(pixel.y),
          pixel.size,
          pixel.size,
        );
      }
      ctx.globalCompositeOperation = 'source-over';
      return (
        // Stryker disable next-line ConditionalExpression: the pixels (1–1.8 s) outlast the flash, ring and bands (0.9 s).
        glitches.length > 0 || pixels.length > 0
      );
    },
  };
};

import {
  between,
  easeOutCubic,
  glow,
  particle,
  pick,
  rgba,
  step,
  unit,
  type Particle,
} from '../kit';
import type { Burst, EffectFactory } from '../types';

// Midnight: a cool starburst – long slowly turning rays, a blue-white core, and twinkling four-point stars.

const COOL = ['#e0f2fe', '#a5b4fc', '#7dd3fc', '#c4b5fd'];
const DURATION = 2;

interface Star {
  readonly burst: Burst;
  readonly reach: number;
  readonly rays: readonly { angle: number; length: number; width: number }[];
  t: number;
}

function sparkle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  angle: number,
  colour: string,
  alpha: number,
) {
  ctx.fillStyle = rgba(colour, alpha);
  ctx.beginPath();
  for (let point = 0; point < 8; point++) {
    const r = point % 2 === 0 ? radius : radius * 0.22;
    const a = angle + (point * Math.PI) / 4;
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
}

export const create: EffectFactory = (random) => {
  const stars: Star[] = [];
  let twinkles: Particle[] = [];
  return {
    fire(burst, size) {
      const reach = unit(size) * (0.4 + 0.4 * burst.power);
      const rays = Array.from(
        { length: 14 + Math.round(10 * burst.power) },
        () => ({
          angle: between(random, 0, Math.PI * 2),
          length: between(random, 0.5, 1.4),
          width: between(random, 0.01, 0.04),
        }),
      );
      stars.push({ burst, reach, rays, t: 0 });
      for (let index = 0; index < 46 * burst.power + 8; index++) {
        const angle = between(random, 0, Math.PI * 2);
        const speed = reach * between(random, 0.3, 1.6);
        twinkles.push(
          particle({
            x: burst.x,
            y: burst.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: between(random, 0.8, 1.9),
            size: between(random, 3, 9),
            colour: pick(COOL, random),
            angle: between(random, 0, Math.PI),
            spin: between(random, -2, 2),
          }),
        );
      }
    },
    draw(ctx, dt) {
      ctx.globalCompositeOperation = 'lighter';
      for (const star of stars) {
        star.t += dt;
        const { x, y, colour } = star.burst;
        const grow = easeOutCubic(star.t / 0.5);
        const fade = Math.max(0, 1 - star.t / DURATION);
        const turn = star.t * 0.25;
        for (const ray of star.rays) {
          const length = star.reach * ray.length * grow;
          const half = ray.width * Math.PI;
          const gradient = ctx.createRadialGradient(x, y, 0, x, y, length);
          gradient.addColorStop(0, rgba('#ffffff', 0.7 * fade));
          gradient.addColorStop(0.3, rgba(colour, 0.35 * fade));
          gradient.addColorStop(1, rgba('#7dd3fc', 0));
          ctx.fillStyle = gradient;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.arc(
            x,
            y,
            length,
            ray.angle + turn - half,
            ray.angle + turn + half,
          );
          ctx.closePath();
          ctx.fill();
        }
        glow(
          ctx,
          x,
          y,
          star.reach * 0.55 * (0.6 + 0.4 * grow),
          '#bae6fd',
          0.7 * fade,
        );
        sparkle(
          ctx,
          x,
          y,
          star.reach * 0.32 * grow * fade,
          turn * 2,
          '#ffffff',
          0.95 * fade,
        );
      }
      for (let index = stars.length - 1; index >= 0; index--)
        if (stars[index].t >= DURATION) stars.splice(index, 1);

      twinkles = step(twinkles, dt, { drag: 2.4 });
      for (const p of twinkles) {
        const life = p.age / p.life;
        const flicker = 0.55 + 0.45 * Math.sin(p.age * 18 + p.size);
        sparkle(
          ctx,
          p.x,
          p.y,
          p.size * (1 - life * 0.5),
          p.angle,
          p.colour,
          (1 - life) * flicker,
        );
      }
      ctx.globalCompositeOperation = 'source-over';
      return (
        stars.length > 0 ||
        // Stryker disable next-line ConditionalExpression: twinkles (1.9 s at most) never outlast their star (2 s).
        twinkles.length > 0
      );
    },
  };
};

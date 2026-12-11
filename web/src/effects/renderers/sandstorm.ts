import {
  between,
  easeOutCubic,
  glow,
  particle,
  ring,
  rgba,
  step,
  streak,
  unit,
  type Particle,
} from '../kit';
import type { Burst, EffectFactory } from '../types';

// Desert: the sun flares – a white-gold disc and its turning rays – and a whirl of sand spirals out of it on the wind,
// leaving a haze of dust that drifts away.

const SAND = ['#f5deb3', '#e8c07a', '#d4a256', '#b9853f'];

interface Flare {
  readonly burst: Burst;
  readonly reach: number;
  readonly rays: readonly number[];
  t: number;
}

export const create: EffectFactory = (random) => {
  const flares: Flare[] = [];
  let grains: Particle[] = [];
  let haze: Particle[] = [];
  return {
    fire(burst, size) {
      const reach = unit(size) * (0.3 + 0.3 * burst.power);
      flares.push({
        burst,
        reach,
        rays: Array.from({ length: 12 }, () => between(random, 0.6, 1)),
        t: 0,
      });
      // The whirl turns one way, its grains flung out and carried round.
      const turn = random() < 0.5 ? -1 : 1;
      for (let index = 0; index < 120 * burst.power + 24; index++) {
        const angle = between(random, 0, Math.PI * 2);
        const speed = reach * between(random, 0.8, 2.6);
        grains.push(
          particle({
            x: burst.x + Math.cos(angle) * reach * 0.1,
            y: burst.y + Math.sin(angle) * reach * 0.1,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: between(random, 1, 1.9),
            size: between(random, 1, 2.4),
            colour: SAND[index % SAND.length],
            spin: turn * between(random, 2.2, 4),
          }),
        );
      }
      for (let index = 0; index < 14 * burst.power + 4; index++)
        haze.push(
          particle({
            x: burst.x + between(random, -reach * 0.4, reach * 0.4),
            y: burst.y + between(random, -reach * 0.3, reach * 0.3),
            vx: reach * between(random, 0.2, 0.7),
            vy: -between(random, 4, 20),
            life: between(random, 2, 2.8),
            size: between(random, 24, 52),
            colour: SAND[index % SAND.length],
          }),
        );
    },
    draw(ctx, dt) {
      // The haze first, under everything: it lingers after the flare.
      haze = step(haze, dt, { drag: 0.6 });
      for (const puff of haze) {
        const life = puff.age / puff.life;
        glow(
          ctx,
          puff.x,
          puff.y,
          puff.size * (1 + life),
          puff.colour,
          0.32 * Math.sin(life * Math.PI),
        );
      }
      ctx.globalCompositeOperation = 'lighter';
      for (const flare of flares) {
        flare.t += dt;
        const { x, y, colour } = flare.burst;
        const fade = Math.max(0, 1 - flare.t / 0.8);
        if (fade > 0) {
          // The rays: long thin wedges round the disc, turning slowly as they fade.
          ctx.fillStyle = rgba('#fbbf24', 0.7 * fade);
          ctx.beginPath();
          flare.rays.forEach((length, index) => {
            const angle =
              (index / flare.rays.length) * Math.PI * 2 + flare.t * 0.9;
            const outer = flare.reach * length * (0.7 + 0.5 * (1 - fade));
            const inner = flare.reach * 0.16;
            const side = Math.PI / flare.rays.length / 3;
            ctx.moveTo(
              x + Math.cos(angle - side) * inner,
              y + Math.sin(angle - side) * inner,
            );
            ctx.lineTo(
              x + Math.cos(angle) * outer,
              y + Math.sin(angle) * outer,
            );
            ctx.lineTo(
              x + Math.cos(angle + side) * inner,
              y + Math.sin(angle + side) * inner,
            );
          });
          ctx.fill();
          glow(ctx, x, y, flare.reach * 0.5, '#fff4cc', 0.95 * fade);
          glow(ctx, x, y, flare.reach * 1.3, '#f59e0b', 0.4 * fade);
        }
        const heat = flare.t / 0.9;
        // Stryker disable next-line ConditionalExpression,EqualityOperator: from 0.9 s on the ring has no alpha left, and ring() draws nothing then.
        if (heat < 1)
          ring(
            ctx,
            x,
            y,
            flare.reach * (0.2 + 1.2 * easeOutCubic(heat)),
            2.5 * (1 - heat) + 0.5,
            colour,
            0.8 * (1 - heat),
          );
      }
      for (let index = flares.length - 1; index >= 0; index--)
        // Stryker disable next-line EqualityOperator: a flare has nothing left to draw at 0.9 s, and its sand keeps the effect going.
        if (flares[index].t > 0.9) flares.splice(index, 1);
      ctx.globalCompositeOperation = 'source-over';
      for (const grain of grains) {
        // Carried round the whirl: the velocity turns a little every frame.
        const turn = grain.spin * dt;
        const vx = grain.vx * Math.cos(turn) - grain.vy * Math.sin(turn);
        grain.vy = grain.vx * Math.sin(turn) + grain.vy * Math.cos(turn);
        grain.vx = vx;
      }
      grains = step(grains, dt, { drag: 1.6 });
      for (const grain of grains)
        streak(ctx, grain, 2, grain.size, 1 - grain.age / grain.life);
      return (
        // Stryker disable next-line ConditionalExpression,LogicalOperator: the haze (2–2.8 s) outlasts the flare (0.9 s) and the sand.
        flares.length > 0 ||
        // Stryker disable next-line ConditionalExpression: the haze outlasts the sand (1–1.9 s) too, every grain of it.
        grains.length > 0 ||
        haze.length > 0
      );
    },
  };
};

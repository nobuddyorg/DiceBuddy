import {
  between,
  easeOutCubic,
  easeOutQuad,
  glow,
  particle,
  ring,
  step,
  streak,
  unit,
  type Particle,
} from '../kit';
import type { Burst, EffectFactory } from '../types';

// Graphite: a clean indigo shockwave – a flash, three expanding rings – and a spray of sparks.

const INDIGO = '#818cf8';
const DURATION = 1.6;

interface Wave {
  readonly burst: Burst;
  readonly reach: number;
  t: number;
}

export const create: EffectFactory = (random) => {
  const waves: Wave[] = [];
  let sparks: Particle[] = [];
  return {
    fire(burst, size) {
      const reach = unit(size) * (0.1 + 0.6 * burst.power);
      waves.push({ burst, reach, t: 0 });
      const count = Math.round(110 * burst.power) + 14;
      for (let index = 0; index < count; index++) {
        const angle = between(random, 0, Math.PI * 2);
        const speed = reach * between(random, 0.9, 3.4);
        sparks.push(
          particle({
            x: burst.x,
            y: burst.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: between(random, 0.6, 1.5),
            size: between(random, 1.6, 3.4),
            colour:
              random() < 0.5
                ? burst.colour
                : random() < 0.5
                  ? INDIGO
                  : '#ffffff',
          }),
        );
      }
    },
    draw(ctx, dt) {
      ctx.globalCompositeOperation = 'lighter';
      for (const wave of waves) {
        wave.t += dt;
        const { x, y, colour } = wave.burst;
        const flash = 1 - wave.t / 0.35;
        // Stryker disable next-line ConditionalExpression,EqualityOperator: glow() draws nothing at an alpha of 0 or less.
        if (flash > 0) {
          glow(ctx, x, y, wave.reach * 0.9, '#ffffff', 0.55 * flash);
          glow(ctx, x, y, wave.reach * 1.4, INDIGO, 0.5 * flash);
        }
        // An afterglow that lingers under the winner's ring.
        const after = Math.max(0, 1 - wave.t / DURATION);
        glow(ctx, x, y, wave.reach * 0.7, colour, 0.35 * after * after);
        // Three waves for the winner; a small burst (one of many, in teams) gets one.
        for (
          let index = 0;
          index < (wave.burst.power >= 0.5 ? 3 : 1);
          index++
        ) {
          const local = (wave.t - index * 0.14) / (DURATION - 0.4);
          if (
            local <= 0 ||
            // Stryker disable next-line ConditionalExpression,EqualityOperator: past its end a ring has no alpha left, and ring() draws nothing then.
            local >= 1
          )
            continue;
          const radius = wave.reach * (0.25 + 1.6 * easeOutCubic(local));
          const fade = 1 - easeOutQuad(local);
          ring(
            ctx,
            x,
            y,
            radius,
            10 * fade + 1,
            index === 0 ? colour : INDIGO,
            0.9 * fade,
          );
          ring(ctx, x, y, radius, 26 * fade + 2, INDIGO, 0.12 * fade);
        }
      }
      for (let index = waves.length - 1; index >= 0; index--)
        if (waves[index].t >= DURATION) waves.splice(index, 1);

      sparks = step(sparks, dt, { drag: 2.6, gravity: 140 });
      for (const spark of sparks) {
        const fade = 1 - spark.age / spark.life;
        streak(ctx, spark, 3.5, spark.size, fade);
        // A bright head on each spark.
        glow(ctx, spark.x, spark.y, spark.size * 3, spark.colour, 0.5 * fade);
      }
      ctx.globalCompositeOperation = 'source-over';
      return (
        waves.length > 0 ||
        // Stryker disable next-line ConditionalExpression: sparks (1.5 s at most) never outlast their wave (1.6 s).
        sparks.length > 0
      );
    },
  };
};

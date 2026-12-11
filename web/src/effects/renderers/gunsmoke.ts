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

// Western: a revolver's muzzle flash – a spiky star of light and a crack of a shock ring – then a drifting cloud of dust.

const DUST = ['#a8896b', '#8b6f52', '#c2a27f', '#6b5844'];

interface Shot {
  readonly burst: Burst;
  readonly reach: number;
  readonly spikes: readonly number[];
  t: number;
}

export const create: EffectFactory = (random) => {
  const shots: Shot[] = [];
  let dust: Particle[] = [];
  let sparks: Particle[] = [];
  return {
    fire(burst, size) {
      const reach = unit(size) * (0.3 + 0.35 * burst.power);
      shots.push({
        burst,
        reach,
        spikes: Array.from({ length: 18 }, () => between(random, 0.35, 1)),
        t: 0,
      });
      for (let index = 0; index < 40 * burst.power + 10; index++) {
        const angle = between(random, 0, Math.PI * 2);
        const speed = reach * between(random, 0.5, 1.9);
        dust.push(
          particle({
            x: burst.x,
            y: burst.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed * 0.6,
            life: between(random, 1.6, 2.8),
            size: between(random, 18, 42),
            colour: DUST[index % DUST.length],
          }),
        );
      }
      for (let index = 0; index < 30 * burst.power + 6; index++) {
        const angle = between(random, 0, Math.PI * 2);
        const speed = reach * between(random, 2, 4.5);
        sparks.push(
          particle({
            x: burst.x,
            y: burst.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: between(random, 0.15, 0.4),
            size: 1.6,
            colour: '#fde68a',
          }),
        );
      }
    },
    draw(ctx, dt) {
      // Dust first, under the flash: it lingers after it.
      dust = step(dust, dt, { drag: 1.8, gravity: -14 });
      for (const puff of dust) {
        const life = puff.age / puff.life;
        glow(
          ctx,
          puff.x,
          puff.y,
          puff.size * (1 + life * 1.8),
          puff.colour,
          0.5 * Math.sin(Math.min(1, life * 1.4) * Math.PI) * (1 - life),
        );
      }
      ctx.globalCompositeOperation = 'lighter';
      for (const shot of shots) {
        shot.t += dt;
        const { x, y, colour } = shot.burst;
        const flash = Math.max(0, 1 - shot.t / 0.22);
        if (flash > 0) {
          ctx.fillStyle = rgba('#fff7d6', flash);
          ctx.beginPath();
          shot.spikes.forEach((length, index) => {
            const angle = (index / shot.spikes.length) * Math.PI * 2;
            const outer = shot.reach * length * (0.6 + 0.4 * flash);
            const inner = shot.reach * 0.12;
            const mid = angle + Math.PI / shot.spikes.length;
            ctx.lineTo(
              x + Math.cos(angle) * outer,
              y + Math.sin(angle) * outer,
            );
            ctx.lineTo(x + Math.cos(mid) * inner, y + Math.sin(mid) * inner);
          });
          ctx.closePath();
          ctx.fill();
          glow(ctx, x, y, shot.reach * 1.4, '#fbbf24', 0.8 * flash);
        }
        const crack = shot.t / 0.5;
        // Stryker disable next-line ConditionalExpression,EqualityOperator: from 0.5 s on the crack's ring has no alpha left, and ring() draws nothing then.
        if (crack < 1)
          ring(
            ctx,
            x,
            y,
            shot.reach * (0.3 + 1.5 * easeOutCubic(crack)),
            3 * (1 - crack) + 0.5,
            colour,
            1 - crack,
          );
      }
      for (let index = shots.length - 1; index >= 0; index--)
        // Stryker disable next-line EqualityOperator: a shot has nothing left to draw at 0.5 s, and its dust keeps the effect going.
        if (shots[index].t > 0.5) shots.splice(index, 1);
      sparks = step(sparks, dt, { drag: 4 });
      for (const spark of sparks)
        streak(ctx, spark, 3, spark.size, 1 - spark.age / spark.life);
      ctx.globalCompositeOperation = 'source-over';
      return (
        // Stryker disable next-line ConditionalExpression: the dust (1.6–2.8 s) outlasts the shot (0.5 s).
        shots.length > 0 ||
        dust.length > 0 ||
        // Stryker disable next-line ConditionalExpression: the dust (1.6–2.8 s) outlasts the sparks too (0.4 s at most).
        sparks.length > 0
      );
    },
  };
};

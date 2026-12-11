import {
  between,
  glow,
  particle,
  rgba,
  step,
  streak,
  unit,
  type Particle,
} from '../kit';
import type { Burst, EffectFactory } from '../types';

// Dwarven forge: an anvil strike – a white-hot flare – and a fountain of sparks that fall and bounce off the floor.

const HEAT = ['#fffbeb', '#fde68a', '#fbbf24', '#f97316', '#dc2626'];

/** The colour of a spark cooling down over its life (0 fresh, 1 spent). */
const heat = (life: number) =>
  // Stryker disable next-line ArithmeticOperator: life is below 1, so the index never passes the last colour and the cap does not bind.
  HEAT[Math.min(HEAT.length - 1, Math.floor(life * HEAT.length))];

interface Strike {
  readonly burst: Burst;
  readonly reach: number;
  t: number;
}

export const create: EffectFactory = (random) => {
  const strikes: Strike[] = [];
  let sparks: Particle[] = [];
  let embers: Particle[] = [];
  let floor = 0;
  let gravity = 900;
  return {
    fire(burst, size) {
      const reach = unit(size) * (0.4 + 0.4 * burst.power);
      floor = size.height;
      gravity = unit(size) * 2.4;
      strikes.push({ burst, reach, t: 0 });
      for (let index = 0; index < 120 * burst.power + 20; index++) {
        const angle = -Math.PI / 2 + between(random, -1.3, 1.3);
        const speed = reach * between(random, 1, 3.4);
        sparks.push(
          particle({
            x: burst.x + between(random, -6, 6),
            y: burst.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: between(random, 0.7, 1.8),
            size: between(random, 1.2, 2.8),
          }),
        );
      }
      for (let index = 0; index < 18 * burst.power + 4; index++)
        embers.push(
          particle({
            x: burst.x + between(random, -reach * 0.3, reach * 0.3),
            y: burst.y + between(random, -10, 10),
            vy: -between(random, 15, 60),
            vx: between(random, -20, 20),
            life: between(random, 1.4, 2.6),
            size: between(random, 2, 4.5),
          }),
        );
    },
    draw(ctx, dt) {
      ctx.globalCompositeOperation = 'lighter';
      for (const strike of strikes) {
        strike.t += dt;
        const { x, y, colour } = strike.burst;
        const fade = Math.max(0, 1 - strike.t / 0.7);
        if (fade > 0) {
          // The flare: wide and flat, as off an anvil's face.
          ctx.save();
          ctx.translate(x, y);
          ctx.scale(1, 0.28);
          glow(
            ctx,
            0,
            0,
            strike.reach * (1.2 + strike.t),
            '#fbbf24',
            0.8 * fade,
          );
          ctx.restore();
          glow(ctx, x, y, strike.reach * 0.6, '#fffbeb', 0.9 * fade * fade);
          glow(ctx, x, y, strike.reach * 1.1, colour, 0.25 * fade);
        }
      }
      for (let index = strikes.length - 1; index >= 0; index--)
        // Stryker disable next-line EqualityOperator: a strike has faded out at 0.7 s, so it draws nothing whether it goes then or a frame later.
        if (strikes[index].t > 0.7) strikes.splice(index, 1);

      sparks = step(sparks, dt, { gravity, drag: 0.8 });
      for (const spark of sparks) {
        // Stryker disable next-line EqualityOperator: a spark exactly on the line, or exactly at rest below it, is chance at floating-point resolution; the bounce differs by a hair at most.
        if (spark.y > floor - 2 && spark.vy > 0) {
          spark.y = floor - 2;
          spark.vy *= -0.35;
          spark.vx *= 0.6;
        }
        const life = spark.age / spark.life;
        spark.colour = heat(life);
        streak(ctx, spark, 3, spark.size * (1 - life * 0.5), 1 - life * life);
      }
      embers = step(embers, dt, { drag: 0.5 });
      for (const ember of embers) {
        const life = ember.age / ember.life;
        const flicker = 0.6 + 0.4 * Math.sin(ember.age * 23 + ember.size * 7);
        glow(
          ctx,
          ember.x,
          ember.y,
          ember.size * 3,
          '#f97316',
          0.6 * (1 - life) * flicker,
        );
        ctx.fillStyle = rgba('#fde68a', (1 - life) * flicker);
        ctx.fillRect(ember.x - 1, ember.y - 1, 2, 2);
      }
      ctx.globalCompositeOperation = 'source-over';
      return (
        // Stryker disable next-line ConditionalExpression,LogicalOperator: the embers (1.4–2.6 s, a score and more of them) outlast the flare (0.7 s).
        strikes.length > 0 ||
        // Stryker disable next-line ConditionalExpression: the embers outlast the sparks (0.7–1.8 s) too, in practice: all of a score and more would have to draw short.
        sparks.length > 0 ||
        embers.length > 0
      );
    },
  };
};

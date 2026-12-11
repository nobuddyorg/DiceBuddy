import { between, glow, particle, step, unit, type Particle } from '../kit';
import type { Burst, EffectFactory } from '../types';

// Dragon: a breath of fire roars in from the edge of the table, engulfs the winner and bursts into a fireball.

const FLAME = [
  '#fef08a',
  '#fde047',
  '#fb923c',
  '#f97316',
  '#ef4444',
  '#991b1b',
];
const flame = (life: number) =>
  // Stryker disable next-line ArithmeticOperator: life is below 1, so the index never passes the last colour and the cap does not bind.
  FLAME[Math.min(FLAME.length - 1, Math.floor(life * FLAME.length))];
const BREATH = 0.6;

interface Breath {
  readonly burst: Burst;
  readonly fromX: number;
  readonly fromY: number;
  readonly reach: number;
  t: number;
  exploded: boolean;
  carry: number;
}

export const create: EffectFactory = (random) => {
  const breaths: Breath[] = [];
  let flames: Particle[] = [];
  let smoke: Particle[] = [];

  const explode = (breath: Breath) => {
    const { x, y } = breath.burst;
    for (let index = 0; index < 90 * breath.burst.power + 20; index++) {
      const angle = between(random, 0, Math.PI * 2);
      const speed = breath.reach * between(random, 0.6, 2.4);
      flames.push(
        particle({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: between(random, 0.5, 1.1),
          size: between(random, 6, 16),
        }),
      );
    }
    for (let index = 0; index < 24 * breath.burst.power + 6; index++)
      smoke.push(
        particle({
          x: x + between(random, -20, 20),
          y: y + between(random, -20, 20),
          vx: between(random, -40, 40),
          vy: -between(random, 30, 90),
          life: between(random, 1.4, 2.4),
          size: between(random, 18, 40),
        }),
      );
  };

  return {
    fire(burst, size) {
      // From whichever side is further away, a little below: the dragon is not on the table.
      const fromLeft = burst.x > size.width / 2;
      breaths.push({
        burst,
        fromX: fromLeft ? -40 : size.width + 40,
        fromY: Math.min(size.height + 40, burst.y + size.height * 0.35),
        reach: unit(size) * (0.3 + 0.3 * burst.power),
        t: 0,
        exploded: false,
        carry: 0,
      });
    },
    draw(ctx, dt) {
      for (const breath of breaths) {
        breath.t += dt;
        if (breath.t < BREATH) {
          breath.carry += dt * 440 * (0.5 + breath.burst.power / 2);
          const dx = breath.burst.x - breath.fromX;
          const dy = breath.burst.y - breath.fromY;
          const distance = Math.hypot(dx, dy);
          const heading = Math.atan2(dy, dx);
          for (; breath.carry >= 1; breath.carry--) {
            const angle = heading + between(random, -0.16, 0.16);
            // Fast enough to reach the winner in about 0.35 s against the flames' drag (1.6/s).
            const speed = distance * 3.7 * between(random, 0.9, 1.12);
            flames.push(
              particle({
                x: breath.fromX,
                y: breath.fromY,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: between(random, 0.45, 0.65),
                size: between(random, 10, 20),
              }),
            );
          }
        } else if (!breath.exploded) {
          breath.exploded = true;
          explode(breath);
        }
      }

      smoke = step(smoke, dt, { drag: 1.2 });
      for (const puff of smoke) {
        const life = puff.age / puff.life;
        glow(
          ctx,
          puff.x,
          puff.y,
          puff.size * (1 + life * 1.5),
          '#44403c',
          0.35 * Math.sin(life * Math.PI),
        );
      }

      ctx.globalCompositeOperation = 'lighter';
      for (const breath of breaths) {
        const since = breath.t - BREATH;
        if (
          since > 0 &&
          // Stryker disable next-line EqualityOperator: at 0.9 s both glows have faded to nothing.
          since < 0.9
        ) {
          const fade = 1 - since / 0.9;
          glow(
            ctx,
            breath.burst.x,
            breath.burst.y,
            breath.reach * (1 + since),
            '#f97316',
            0.7 * fade,
          );
          glow(
            ctx,
            breath.burst.x,
            breath.burst.y,
            breath.reach * 0.6,
            '#fffbeb',
            0.9 * fade * fade,
          );
        }
      }
      flames = step(flames, dt, { drag: 1.6, gravity: -120 });
      for (const fire of flames) {
        const life = fire.age / fire.life;
        glow(
          ctx,
          fire.x,
          fire.y,
          fire.size * (1 + life * 2.2),
          flame(life),
          0.55 * (1 - life),
        );
      }
      ctx.globalCompositeOperation = 'source-over';
      for (let index = breaths.length - 1; index >= 0; index--)
        // Stryker disable next-line EqualityOperator: a breath has nothing left to draw at 1.5 s, and its smoke keeps the effect going.
        if (breaths[index].t > BREATH + 0.9) breaths.splice(index, 1);
      return (
        breaths.length > 0 ||
        // Stryker disable next-line ConditionalExpression: flames never outlast the breath that blew them (1.5 s) or the fireball's smoke (1.4 s at least).
        flames.length > 0 ||
        smoke.length > 0
      );
    },
  };
};

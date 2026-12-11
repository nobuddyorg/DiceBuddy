import {
  between,
  easeOutCubic,
  glow,
  particle,
  ring,
  step,
  streak,
  unit,
  type Particle,
} from '../kit';
import type { Burst, EffectFactory } from '../types';

// Ocean: the winner breaks the surface – a flash of light on the water, a crown of spray thrown up and falling back,
// rings of foam spreading out flat across the water, and bubbles rising and wobbling as they go.

const LIFE = 2.4;
const SPRAY = ['#ffffff', '#dbeafe', '#93c5fd', '#60a5fa'];
const FOAM = '#eff6ff';
const BUBBLE = '#dbeafe';

/** The foam rings: how many, how long after one another they start, and how long each spreads. */
const RINGS = 3;
const RING_GAP = 0.1875;
const RING_LIFE = 1.25;

interface Splash {
  readonly burst: Burst;
  readonly reach: number;
  readonly spray: Particle[];
  readonly bubbles: Particle[];
  t: number;
}

export const create: EffectFactory = (random) => {
  const splashes: Splash[] = [];
  return {
    fire(burst, size) {
      const reach = unit(size) * (0.3 + 0.35 * burst.power);
      const spray = Array.from(
        { length: Math.round(44 * burst.power) + 12 },
        (_, index) => {
          // Thrown upwards in a crown, within 43° either side of straight up.
          const angle = between(
            random,
            -Math.PI / 2 - 0.75,
            0.75 - Math.PI / 2,
          );
          const speed = reach * between(random, 1.8, 3.4);
          return particle({
            x: burst.x,
            y: burst.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: between(random, 0.8, 1.4),
            size: between(random, 2, 4.5),
            colour: SPRAY[index % SPRAY.length],
          });
        },
      );
      const bubbles = Array.from(
        { length: Math.round(24 * burst.power) + 6 },
        () =>
          particle({
            x: burst.x + between(random, -0.5, 0.5) * reach,
            y: burst.y + between(random, 0, 0.3) * reach,
            vy: -reach * between(random, 0.3, 0.8),
            life: between(random, 1.2, 2.2),
            size: between(random, 2, 6),
            // The phase of its wobble.
            angle: between(random, 0, Math.PI * 2),
            colour: BUBBLE,
          }),
      );
      splashes.push({ burst, reach, spray, bubbles, t: 0 });
    },
    draw(ctx, dt) {
      for (const splash of splashes) {
        splash.t += dt;
        const { x, y, colour } = splash.burst;
        glow(
          ctx,
          x,
          y,
          splash.reach * 1.1,
          '#bae6fd',
          0.7 * Math.max(0, 1 - splash.t / 0.35),
        );

        // Foam rings, flattened as ripples are seen across the water; the first in the winner's colour.
        for (let index = 0; index < RINGS; index++) {
          const local = (splash.t - index * RING_GAP) / RING_LIFE;
          if (local <= 0 || local >= 1) continue;
          const fade = 1 - local;
          ctx.save();
          ctx.translate(x, y);
          ctx.scale(1, 0.4);
          ring(
            ctx,
            0,
            0,
            splash.reach * (0.15 + easeOutCubic(local)),
            6 * fade + 1,
            index === 0 ? colour : FOAM,
            fade,
          );
          ctx.restore();
        }

        // Bubbles rising, each wobbling to its own phase.
        step(splash.bubbles, dt, { drag: 0.4 });
        for (const bubble of splash.bubbles) {
          const wobble = Math.sin(bubble.age * 6 + bubble.angle) * bubble.size;
          ring(
            ctx,
            bubble.x + wobble,
            bubble.y,
            bubble.size,
            1.2,
            bubble.colour,
            0.8 * (1 - bubble.age / bubble.life),
          );
        }

        // The spray: bright drops thrown up and falling back, each catching the light.
        ctx.globalCompositeOperation = 'lighter';
        step(splash.spray, dt, { gravity: splash.reach * 5, drag: 0.5 });
        for (const drop of splash.spray) {
          const left = 1 - drop.age / drop.life;
          streak(ctx, drop, 2.5, drop.size, left);
          glow(ctx, drop.x, drop.y, drop.size * 3, drop.colour, 0.5 * left);
        }
        ctx.globalCompositeOperation = 'source-over';
      }
      for (let index = splashes.length - 1; index >= 0; index--)
        if (splashes[index].t >= LIFE) splashes.splice(index, 1);
      return splashes.length > 0;
    },
  };
};

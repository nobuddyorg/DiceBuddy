import { easeOutCubic, easeOutQuad, ring, unit } from '../kit';
import type { Burst, EffectFactory } from '../types';

// Mono: crisp black and white – a white disc that snaps open into hard-edged ripples, alternating white and black.

const LIFE = 1.7;
const RINGS = 6;

interface Ripple {
  readonly burst: Burst;
  readonly reach: number;
  t: number;
}

export const create: EffectFactory = () => {
  const ripples: Ripple[] = [];
  return {
    fire(burst, size) {
      ripples.push({
        burst,
        reach: unit(size) * (0.35 + 0.45 * burst.power),
        t: 0,
      });
    },
    draw(ctx, dt) {
      for (const ripple of ripples) {
        ripple.t += dt;
        const { x, y } = ripple.burst;
        // The disc: snaps out, then a black hole punches through it.
        const open = easeOutCubic(ripple.t / 0.28);
        const disc =
          ripple.reach * 0.34 * open * Math.max(0, 1 - ripple.t / 0.9);
        if (disc > 0) {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(x, y, disc, 0, Math.PI * 2);
          ctx.fill();
          const hole = disc * easeOutQuad((ripple.t - 0.12) / 0.6);
          if (hole > 0) {
            ctx.fillStyle = '#000000';
            ctx.beginPath();
            ctx.arc(x, y, hole, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        for (let index = 0; index < RINGS; index++) {
          const local = (ripple.t - index * 0.09) / (LIFE - 0.5);
          if (
            local <= 0 ||
            // Stryker disable next-line ConditionalExpression,EqualityOperator: past its end a ring has no alpha left, and ring() draws nothing then.
            local >= 1
          )
            continue;
          const radius = ripple.reach * (0.2 + 1.7 * easeOutCubic(local));
          const fade = 1 - local;
          const white = index % 2 === 0;
          // Black rings get a hairline white edge, so they read on a black stage.
          ring(
            ctx,
            x,
            y,
            radius,
            (white ? 5 : 9) * fade + 1,
            white ? '#ffffff' : '#000000',
            fade,
          );
          if (!white)
            ring(
              ctx,
              x,
              y,
              radius + (9 * fade + 1) / 2,
              1,
              '#ffffff',
              0.6 * fade,
            );
        }
      }
      for (let index = ripples.length - 1; index >= 0; index--)
        if (ripples[index].t >= LIFE) ripples.splice(index, 1);
      return ripples.length > 0;
    },
  };
};

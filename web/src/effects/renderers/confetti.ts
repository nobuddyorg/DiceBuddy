import {
  between,
  glow,
  particle,
  pick,
  rgba,
  step,
  unit,
  type Particle,
} from '../kit';
import type { Burst, EffectFactory } from '../types';

// Porcelain: soft confetti – pastel paper squares and dots thrown up from the winner, fluttering down.

const PASTEL = [
  '#fda4af',
  '#fcd34d',
  '#a7f3d0',
  '#bae6fd',
  '#ddd6fe',
  '#fbcfe8',
  '#fef3c7',
];

interface Puff {
  readonly burst: Burst;
  readonly radius: number;
  t: number;
}

export const create: EffectFactory = (random) => {
  let pieces: Particle[] = [];
  const puffs: Puff[] = [];
  let gravity = 600;
  return {
    fire(burst, size) {
      const reach = unit(size);
      gravity = reach * 1.1;
      puffs.push({ burst, radius: reach * 0.3 * (0.5 + burst.power), t: 0 });
      const count = Math.round(150 * burst.power) + 20;
      for (let index = 0; index < count; index++) {
        const angle = -Math.PI / 2 + between(random, -1.25, 1.25);
        const speed =
          reach * between(random, 0.7, 2.1) * (0.6 + 0.4 * burst.power);
        pieces.push(
          particle({
            x: burst.x,
            y: burst.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: between(random, 1.8, 3),
            size: between(random, 7, 15),
            colour: index % 9 === 0 ? burst.colour : pick(PASTEL, random),
            angle: between(random, 0, Math.PI * 2),
            // Fast spinners are drawn as dots, the rest as paper strips.
            spin: between(random, -9, 9),
          }),
        );
      }
    },
    draw(ctx, dt) {
      for (const puff of puffs) {
        puff.t += dt;
        const fade = Math.max(0, 1 - puff.t / 0.6);
        glow(
          ctx,
          puff.burst.x,
          puff.burst.y,
          puff.radius * (0.5 + puff.t * 1.5),
          '#fff7ed',
          0.5 * fade,
        );
      }
      for (let index = puffs.length - 1; index >= 0; index--)
        // Stryker disable next-line EqualityOperator: a puff has faded out at 0.6 s, so it draws nothing whether it goes then or a frame later.
        if (puffs[index].t > 0.6) puffs.splice(index, 1);

      pieces = step(pieces, dt, { gravity, drag: 2.2 });
      for (const piece of pieces) {
        const fade = Math.min(1, (piece.life - piece.age) / 0.6);
        // Flutter: a sideways sway, and the paper turning edge-on and back.
        const sway = Math.sin(piece.age * 7 + piece.spin) * piece.size * 0.6;
        const flip = Math.cos(piece.age * piece.spin * 0.9);
        ctx.save();
        ctx.translate(piece.x + sway, piece.y);
        ctx.rotate(piece.angle);
        ctx.fillStyle = rgba(piece.colour, 0.95 * fade);
        // Stryker disable next-line EqualityOperator: a spin of exactly ±6 would need a draw of 1/6 or 5/6, which a 32-bit draw never gives.
        if (Math.abs(piece.spin) > 6) {
          ctx.beginPath();
          ctx.arc(0, 0, piece.size * 0.42, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.scale(1, Math.max(0.12, Math.abs(flip)));
          ctx.fillRect(
            -piece.size / 2,
            -piece.size * 0.32,
            piece.size,
            piece.size * 0.64,
          );
        }
        ctx.restore();
      }
      return (
        pieces.length > 0 ||
        // Stryker disable next-line ConditionalExpression: a puff (0.6 s) never outlasts the paper thrown with it (1.8 s at least).
        puffs.length > 0
      );
    },
  };
};

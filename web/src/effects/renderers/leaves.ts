import { between, easeOutCubic, glow, pick, rgba, unit } from '../kit';
import type { EffectFactory } from '../types';

// Elven: silver leaves that swirl out from the winner in a widening spiral, with a glitter of starlight.

const SILVER = ['#f1f5f9', '#e2e8f0', '#cbd5e1', '#d9f99d', '#bbf7d0'];
const LIFE = 2.6;

interface Leaf {
  readonly cx: number;
  readonly cy: number;
  readonly start: number;
  readonly reach: number;
  readonly turns: number;
  readonly size: number;
  readonly colour: string;
  readonly delay: number;
  readonly tilt: number;
  t: number;
}

interface Glint {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly delay: number;
  t: number;
}

function leafShape(ctx: CanvasRenderingContext2D, size: number) {
  ctx.beginPath();
  ctx.moveTo(-size, 0);
  ctx.quadraticCurveTo(0, -size * 0.55, size, 0);
  ctx.quadraticCurveTo(0, size * 0.55, -size, 0);
  ctx.closePath();
}

export const create: EffectFactory = (random) => {
  const leaves: Leaf[] = [];
  const glints: Glint[] = [];
  const halos: {
    x: number;
    y: number;
    colour: string;
    reach: number;
    t: number;
  }[] = [];
  return {
    fire(burst, size) {
      const reach = unit(size) * (0.3 + 0.35 * burst.power);
      halos.push({ x: burst.x, y: burst.y, colour: burst.colour, reach, t: 0 });
      const direction = random() < 0.5 ? -1 : 1;
      for (let index = 0; index < 52 * burst.power + 10; index++)
        leaves.push({
          cx: burst.x,
          cy: burst.y,
          start: between(random, 0, Math.PI * 2),
          reach: reach * between(random, 0.7, 1.7),
          turns: direction * between(random, 1.4, 2.4),
          size: between(random, 9, 17),
          colour: pick(SILVER, random),
          delay: between(random, 0, 0.35),
          tilt: between(random, 0, Math.PI),
          t: 0,
        });
      for (let index = 0; index < 30 * burst.power + 6; index++) {
        const angle = between(random, 0, Math.PI * 2);
        const distance = reach * Math.sqrt(random()) * 1.6;
        glints.push({
          x: burst.x + Math.cos(angle) * distance,
          y: burst.y + Math.sin(angle) * distance,
          size: between(random, 1, 2.6),
          delay: between(random, 0.2, 1.6),
          t: 0,
        });
      }
    },
    draw(ctx, dt) {
      ctx.globalCompositeOperation = 'lighter';
      for (const halo of halos) {
        halo.t += dt;
        const fade = Math.max(0, 1 - halo.t / 1.4);
        glow(
          ctx,
          halo.x,
          halo.y,
          halo.reach * (0.7 + halo.t * 0.6),
          '#e2e8f0',
          0.35 * fade,
        );
        glow(ctx, halo.x, halo.y, halo.reach * 0.6, halo.colour, 0.3 * fade);
      }
      for (let index = halos.length - 1; index >= 0; index--)
        // Stryker disable next-line EqualityOperator: a halo has faded out at 1.4 s, so it draws nothing whether it goes then or a frame later.
        if (halos[index].t > 1.4) halos.splice(index, 1);

      for (const glint of glints) {
        glint.t += dt;
        const local = (glint.t - glint.delay) / 0.6;
        // Stryker disable next-line EqualityOperator: at either end a glint's shine is sin(0) or sin(π), nothing to see.
        if (local <= 0 || local >= 1) continue;
        const shine = Math.sin(local * Math.PI);
        glow(ctx, glint.x, glint.y, glint.size * 6, '#f8fafc', 0.5 * shine);
        ctx.fillStyle = rgba('#ffffff', shine);
        ctx.fillRect(
          glint.x - glint.size / 2,
          glint.y - glint.size * 2,
          glint.size,
          glint.size * 4,
        );
        ctx.fillRect(
          glint.x - glint.size * 2,
          glint.y - glint.size / 2,
          glint.size * 4,
          glint.size,
        );
      }
      for (let index = glints.length - 1; index >= 0; index--)
        // Stryker disable next-line EqualityOperator: a glint has stopped shining at its end, so it draws nothing whether it goes then or a frame later.
        if (glints[index].t > glints[index].delay + 0.6)
          glints.splice(index, 1);

      ctx.globalCompositeOperation = 'source-over';
      for (const leaf of leaves) {
        leaf.t += dt;
        const local = (leaf.t - leaf.delay) / (LIFE - 0.4);
        // Stryker disable next-line EqualityOperator: at either end a leaf's fade is 0, nothing to see.
        if (local <= 0 || local >= 1) continue;
        const spread = easeOutCubic(local);
        const angle = leaf.start + leaf.turns * spread * Math.PI;
        const x = leaf.cx + Math.cos(angle) * leaf.reach * spread;
        // A little drift downwards, as leaves settle.
        const y =
          leaf.cy +
          Math.sin(angle) * leaf.reach * spread +
          local * local * leaf.reach * 0.4;
        const fade = Math.min(1, local * 6) * (1 - local);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(
          angle + Math.PI / 2 + leaf.tilt + Math.sin(leaf.t * 4) * 0.5,
        );
        ctx.scale(1, 0.55 + 0.45 * Math.abs(Math.cos(leaf.t * 3 + leaf.tilt)));
        leafShape(ctx, leaf.size);
        ctx.fillStyle = rgba(leaf.colour, 0.9 * fade);
        ctx.fill();
        // The midrib.
        ctx.strokeStyle = rgba('#64748b', 0.6 * fade);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-leaf.size * 0.85, 0);
        ctx.lineTo(leaf.size * 0.85, 0);
        ctx.stroke();
        ctx.restore();
      }
      for (let index = leaves.length - 1; index >= 0; index--)
        if (leaves[index].t >= LIFE + leaves[index].delay)
          leaves.splice(index, 1);
      return (
        leaves.length > 0 ||
        // Stryker disable next-line ConditionalExpression: the leaves (2.6 s and more) outlast the glints (2.2 s at most).
        glints.length > 0 ||
        // Stryker disable next-line ConditionalExpression: the leaves (2.6 s and more) outlast the halo (1.4 s).
        halos.length > 0
      );
    },
  };
};

import { between, easeOutCubic, glow, unit } from '../kit';
import type { Burst, EffectFactory } from '../types';

// Cosmic horror: reality tears open at the winner – an iridescent rift – and void tentacles grope out of it.

const LIFE = 2.6;

interface Tentacle {
  readonly angle: number;
  readonly length: number;
  readonly phase: number;
  readonly width: number;
}

interface Rift {
  readonly burst: Burst;
  readonly reach: number;
  readonly jag: readonly number[];
  readonly tentacles: readonly Tentacle[];
  readonly motes: { angle: number; distance: number; speed: number }[];
  t: number;
}

const hue = (base: number, t: number) =>
  `hsl(${(base + t * 160) % 360} 95% 70%)`;

/** How far open the rift is: quick to tear, holding, then closing. */
function openness(t: number): number {
  // Stryker disable next-line EqualityOperator: at 0.35 s the rift is fully open either way, easeOutCubic(1) being 1.
  if (t < 0.35) return easeOutCubic(t / 0.35);
  // Stryker disable next-line EqualityOperator: at LIFE − 0.7 the closing starts from 1, the same openness.
  if (t < LIFE - 0.7) return 1;
  return Math.max(0, (LIFE - t) / 0.7);
}

/** The points of a tentacle at time `t`, each with the width of the segment ending there. */
function tentaclePath(
  tentacle: Tentacle,
  x: number,
  y: number,
  t: number,
  open: number,
): { x: number; y: number; width: number }[] {
  const reach = tentacle.length * easeOutCubic((t - 0.25) / 0.9) * open;
  // Stryker disable next-line EqualityOperator,ArrayDeclaration: a reach of exactly 1 px is chance at floating-point resolution, and a path of fewer than two points draws no segment.
  if (reach <= 1) return [];
  const segments = 18;
  const points = [{ x, y, width: tentacle.width }];
  let angle = tentacle.angle;
  for (let index = 1; index <= segments; index++) {
    const along = index / segments;
    angle += Math.sin(t * 3.2 + tentacle.phase + along * 5) * 0.16;
    const previous = points[index - 1];
    points.push({
      x: previous.x + Math.cos(angle) * (reach / segments),
      y: previous.y + Math.sin(angle) * (reach / segments),
      width: tentacle.width * (1 - along * 0.85),
    });
  }
  return points;
}

export const create: EffectFactory = (random) => {
  const rifts: Rift[] = [];
  return {
    fire(burst, size) {
      const reach = unit(size) * (0.3 + 0.35 * burst.power);
      rifts.push({
        burst,
        reach,
        jag: Array.from({ length: 13 }, () => between(random, -1, 1)),
        tentacles: Array.from(
          { length: Math.round(5 * burst.power) + 2 },
          () => ({
            angle: between(random, 0, Math.PI * 2),
            length: reach * between(random, 0.8, 1.6),
            phase: between(random, 0, Math.PI * 2),
            width: between(random, 7, 14),
          }),
        ),
        motes: Array.from(
          { length: Math.round(50 * burst.power) + 10 },
          () => ({
            angle: between(random, 0, Math.PI * 2),
            distance: reach * between(random, 0.8, 2.2),
            speed: between(random, 0.5, 1.2),
          }),
        ),
        t: 0,
      });
    },
    draw(ctx, dt) {
      for (const rift of rifts) {
        rift.t += dt;
        const { x, y } = rift.burst;
        const open = openness(rift.t);
        const height = rift.reach * 1.3;

        // Motes of light sucked into the void.
        ctx.globalCompositeOperation = 'lighter';
        for (const mote of rift.motes) {
          mote.distance = Math.max(
            0,
            mote.distance - mote.speed * rift.reach * dt,
          );
          mote.angle += dt * 1.5;
          // Stryker disable next-line EqualityOperator: a mote exactly 2 px from the centre is chance at floating-point resolution, and a pixel either way.
          if (mote.distance <= 2) continue;
          const mx = x + Math.cos(mote.angle) * mote.distance;
          const my = y + Math.sin(mote.angle) * mote.distance;
          ctx.fillStyle = hue(mote.angle * 40, rift.t);
          ctx.globalAlpha = Math.min(1, mote.distance / rift.reach) * open;
          ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
        }
        ctx.globalAlpha = 1;
        glow(ctx, x, y, rift.reach * 1.2, '#7c3aed', 0.35 * open);

        // Tentacles: dark, tapered, writhing, rimmed with a sickly violet glow – all rims first, so no segment's
        // rim is painted over its neighbour's dark body.
        ctx.globalCompositeOperation = 'source-over';
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const bodies = rift.tentacles.map((tentacle) =>
          tentaclePath(tentacle, x, y, rift.t, open),
        );
        for (const pass of ['rim', 'body'] as const)
          for (const points of bodies)
            for (let index = 1; index < points.length; index++) {
              const along = index / (points.length - 1);
              const width = points[index].width;
              ctx.strokeStyle =
                pass === 'rim'
                  ? `hsl(${275 + 35 * Math.sin(rift.t * 2 + along * 4)} 85% 62% / ${0.6 * open})`
                  : '#0b0614';
              ctx.lineWidth = pass === 'rim' ? width + 5 : width;
              ctx.beginPath();
              ctx.moveTo(points[index - 1].x, points[index - 1].y);
              ctx.lineTo(points[index].x, points[index].y);
              ctx.stroke();
            }

        // The rift: a jagged lens of nothing with an iridescent edge.
        if (open > 0) {
          const last = rift.jag.length - 1;
          const point = (index: number, side: number) => {
            const along = index / last;
            const bulge = Math.sin(along * Math.PI) * rift.reach * 0.16 * open;
            return [
              x + rift.jag[index] * rift.reach * 0.06 + side * bulge,
              y - height / 2 + along * height,
            ] as const;
          };
          ctx.beginPath();
          for (let index = 0; index <= last; index++)
            ctx.lineTo(...point(index, -1));
          for (let index = last; index >= 0; index--)
            ctx.lineTo(...point(index, 1));
          ctx.closePath();
          const gradient = ctx.createLinearGradient(
            x,
            y - height / 2,
            x,
            y + height / 2,
          );
          for (let stop = 0; stop <= 4; stop++)
            gradient.addColorStop(stop / 4, hue(stop * 70, rift.t));
          ctx.fillStyle = '#000000';
          ctx.fill();
          ctx.strokeStyle = gradient;
          ctx.lineWidth = 3 + 3 * open;
          ctx.stroke();
          ctx.globalCompositeOperation = 'lighter';
          ctx.lineWidth = 14;
          ctx.globalAlpha = 0.25 * open;
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
        }
      }
      for (let index = rifts.length - 1; index >= 0; index--)
        if (rifts[index].t >= LIFE) rifts.splice(index, 1);
      return rifts.length > 0;
    },
  };
};

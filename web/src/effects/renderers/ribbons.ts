import { between, glow, pick, rgba, unit } from '../kit';
import type { EffectFactory } from '../types';

// Aurora: colour ribbons that unfurl from the winner in curling arcs, like the northern lights, and fade.

const AURORA = ['#2dd4bf', '#4ade80', '#a78bfa', '#f472b6', '#38bdf8'];
const LIFE = 2.2;
const TRAIL = 34;

interface Ribbon {
  x: number;
  y: number;
  angle: number;
  speed: number;
  readonly turn: number;
  readonly wobble: number;
  readonly width: number;
  readonly colour: string;
  readonly points: { x: number; y: number }[];
  t: number;
}

interface Bloom {
  readonly x: number;
  readonly y: number;
  readonly colour: string;
  readonly radius: number;
  t: number;
}

export const create: EffectFactory = (random) => {
  const ribbons: Ribbon[] = [];
  const blooms: Bloom[] = [];
  return {
    fire(burst, size) {
      const reach = unit(size);
      blooms.push({
        x: burst.x,
        y: burst.y,
        colour: burst.colour,
        radius: reach * 0.5 * (0.5 + burst.power),
        t: 0,
      });
      const count = Math.round(7 * burst.power) + 3;
      const offset = between(random, 0, Math.PI * 2);
      for (let index = 0; index < count; index++) {
        ribbons.push({
          x: burst.x,
          y: burst.y,
          angle: offset + (index / count) * Math.PI * 2,
          speed:
            reach * between(random, 0.55, 0.95) * (0.6 + 0.4 * burst.power),
          // Stryker disable next-line ArithmeticOperator: the sign is ±1, and x · ±1 = x / ±1.
          turn: between(random, 1.2, 2.6) * (random() < 0.5 ? -1 : 1),
          wobble: between(random, 0, Math.PI * 2),
          width: between(random, 7, 15) * (0.6 + 0.4 * burst.power),
          colour: index === 0 ? burst.colour : pick(AURORA, random),
          points: [{ x: burst.x, y: burst.y }],
          t: 0,
        });
      }
    },
    draw(ctx, dt) {
      ctx.globalCompositeOperation = 'lighter';
      for (const bloom of blooms) {
        bloom.t += dt;
        const fade = Math.max(0, 1 - bloom.t / 1.2);
        glow(
          ctx,
          bloom.x,
          bloom.y,
          bloom.radius * (0.6 + bloom.t),
          bloom.colour,
          0.45 * fade,
        );
        glow(
          ctx,
          bloom.x,
          bloom.y,
          bloom.radius * 0.5,
          '#ecfeff',
          0.5 * fade * fade,
        );
      }
      for (let index = blooms.length - 1; index >= 0; index--)
        // Stryker disable next-line EqualityOperator: a bloom has faded out at 1.2 s, so it draws nothing whether it goes then or a frame later.
        if (blooms[index].t > 1.2) blooms.splice(index, 1);

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const ribbon of ribbons) {
        ribbon.t += dt;
        const alive = ribbon.t < LIFE * 0.7;
        if (alive) {
          ribbon.angle +=
            (ribbon.turn + Math.sin(ribbon.t * 5 + ribbon.wobble) * 1.6) * dt;
          ribbon.speed *= Math.exp(-0.9 * dt);
          ribbon.x += Math.cos(ribbon.angle) * ribbon.speed * dt;
          ribbon.y += Math.sin(ribbon.angle) * ribbon.speed * dt;
          ribbon.points.push({ x: ribbon.x, y: ribbon.y });
        }
        // Shifting an empty trail does nothing.
        if (ribbon.points.length > TRAIL || !alive) ribbon.points.shift();
        const fade = Math.max(0, 1 - ribbon.t / LIFE);
        const points = ribbon.points;
        for (let index = 1; index < points.length; index++) {
          const along = index / points.length;
          ctx.strokeStyle = rgba(ribbon.colour, 0.75 * along * fade);
          ctx.lineWidth = ribbon.width * (0.25 + along);
          ctx.beginPath();
          ctx.moveTo(points[index - 1].x, points[index - 1].y);
          ctx.lineTo(points[index].x, points[index].y);
          ctx.stroke();
        }
        const head = points[points.length - 1];
        if (head)
          glow(
            ctx,
            head.x,
            head.y,
            ribbon.width * 2.2,
            ribbon.colour,
            0.6 * fade,
          );
      }
      for (let index = ribbons.length - 1; index >= 0; index--)
        if (ribbons[index].t >= LIFE || ribbons[index].points.length === 0)
          ribbons.splice(index, 1);
      ctx.globalCompositeOperation = 'source-over';
      return (
        ribbons.length > 0 ||
        // Stryker disable next-line ConditionalExpression: a bloom (1.2 s) never outlasts its ribbons, which grow until 1.54 s.
        blooms.length > 0
      );
    },
  };
};

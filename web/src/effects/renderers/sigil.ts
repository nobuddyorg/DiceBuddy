import {
  between,
  easeOutCubic,
  glow,
  particle,
  pick,
  ring,
  rgba,
  step,
  unit,
  type Particle,
} from '../kit';
import type { Burst, EffectFactory } from '../types';

// Arcane: a sigil inscribes itself round the chosen finger – a circle drawn stroke by stroke, a turning eight-point
// star inside it, runes round its rim – then flares, and motes of violet and gold light float up from it.

const MOTES = ['#e9d5ff', '#c4b5fd', '#a78bfa', '#fde68a'];
const DURATION = 1.5;
/** How long the circle takes to draw itself, a share of the whole. */
const INSCRIBE = 0.35;
const RUNES = 12;

interface Sigil {
  readonly burst: Burst;
  readonly reach: number;
  /** Which way it turns: 1 or -1. */
  readonly turn: number;
  t: number;
}

/** An eight-point star: two squares, one turned an eighth round over the other. */
function star(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  angle: number,
) {
  for (const offset of [0, Math.PI / 4]) {
    ctx.beginPath();
    for (let corner = 0; corner < 4; corner++) {
      const a = angle + offset + (corner * Math.PI) / 2;
      ctx.lineTo(x + Math.cos(a) * radius, y + Math.sin(a) * radius);
    }
    ctx.closePath();
    ctx.stroke();
  }
}

/**
 * The runes round the rim: each a short stroke across the ring with a tick at its tip, alternately left and right.
 * Only as many as the circle has reached (`drawn`, 0–1) are there yet.
 */
function runes(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  angle: number,
  drawn: number,
) {
  ctx.beginPath();
  for (let index = 0; index < RUNES * drawn; index++) {
    const a = angle + (index * Math.PI * 2) / RUNES;
    const inner = radius * 0.86;
    const outer = radius * 0.98;
    const side = index % 2 === 0 ? 0.06 : -0.06;
    ctx.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner);
    ctx.lineTo(x + Math.cos(a) * outer, y + Math.sin(a) * outer);
    ctx.lineTo(
      x + Math.cos(a + side) * radius * 0.93,
      y + Math.sin(a + side) * radius * 0.93,
    );
  }
  ctx.stroke();
}

export const create: EffectFactory = (random) => {
  const sigils: Sigil[] = [];
  // Motes wait (their age below 0) until the circle has closed, then float up.
  let waiting: Particle[] = [];
  let motes: Particle[] = [];
  return {
    fire(burst, size) {
      const reach = unit(size) * (0.22 + 0.2 * burst.power);
      sigils.push({ burst, reach, turn: random() < 0.5 ? 1 : -1, t: 0 });
      for (let index = 0; index < 36 * burst.power + 8; index++) {
        const angle = between(random, 0, Math.PI * 2);
        const from = reach * between(random, 0.2, 1);
        waiting.push(
          particle({
            x: burst.x + Math.cos(angle) * from,
            y: burst.y + Math.sin(angle) * from,
            vx: Math.cos(angle) * reach * between(random, 0.1, 0.5),
            vy: -reach * between(random, 0.3, 1.1),
            // Each mote waits for the circle to close before it shows.
            age: -between(random, INSCRIBE, 0.7) * DURATION,
            life: between(random, 0.9, 1.8),
            size: between(random, 2.5, 6),
            colour: pick(MOTES, random),
            angle: between(random, 0, Math.PI * 2),
            spin: between(random, 4, 9),
          }),
        );
      }
    },
    draw(ctx, dt) {
      ctx.globalCompositeOperation = 'lighter';
      for (const sigil of sigils) {
        sigil.t += dt;
        const life = sigil.t / DURATION;
        const { x, y, colour } = sigil.burst;
        const drawn = Math.min(1, life / INSCRIBE);
        // After it has closed, the circle flares a little wider and fades.
        const flare = Math.max(0, (life - INSCRIBE) / (1 - INSCRIBE));
        const radius = sigil.reach * (0.85 + 0.25 * easeOutCubic(flare));
        const fade = 1 - flare;
        const angle = sigil.turn * sigil.t * 1.2;
        glow(ctx, x, y, radius * 1.3, colour, 0.35 * fade);
        ctx.lineCap = 'round';
        ctx.strokeStyle = rgba('#ede9fe', fade);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, radius, angle, angle + Math.PI * 2 * drawn);
        ctx.stroke();
        ring(ctx, x, y, radius * 0.72, 1, colour, fade * drawn);
        ctx.strokeStyle = rgba('#c4b5fd', fade * drawn);
        ctx.lineWidth = 1.4;
        star(ctx, x, y, radius * 0.7, -angle);
        runes(ctx, x, y, radius, angle, drawn);
        // The moment it closes, a flash of gold at its heart.
        glow(
          ctx,
          x,
          y,
          radius * 0.6,
          '#fde68a',
          drawn < 1 ? 0 : 0.9 * fade ** 4,
        );
      }
      for (let index = sigils.length - 1; index >= 0; index--)
        if (sigils[index].t >= DURATION) sigils.splice(index, 1);
      for (const mote of waiting) mote.age += dt;
      // Stryker disable next-line EqualityOperator: a mote's wait is a random fraction of a second, so its age never lands on exactly 0.
      motes.push(...waiting.filter((mote) => mote.age >= 0));
      // Stryker disable next-line EqualityOperator: as above.
      waiting = waiting.filter((mote) => mote.age < 0);
      motes = step(motes, dt, { drag: 1.2, gravity: -20 });
      for (const mote of motes) {
        const life = mote.age / mote.life;
        // A twinkle: brightening and dimming as it turns.
        const alpha = (1 - life) * (0.6 + 0.4 * Math.sin(mote.angle));
        glow(ctx, mote.x, mote.y, mote.size * 3.5, mote.colour, alpha * 0.7);
        ctx.fillStyle = rgba(mote.colour, alpha);
        ctx.fillRect(
          mote.x - mote.size / 4,
          mote.y - mote.size / 4,
          mote.size / 2,
          mote.size / 2,
        );
      }
      ctx.globalCompositeOperation = 'source-over';
      // No mote waits longer (1.05 s at most) than its sigil lasts (1.5 s): while any waits, the sigil keeps it going.
      return sigils.length > 0 || motes.length > 0;
    },
  };
};

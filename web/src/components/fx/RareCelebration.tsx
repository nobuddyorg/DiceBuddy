'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { rarity, rollOdds } from '@/engine/odds';
import {
  burst,
  celebrationPattern,
  particleAlpha,
  step,
  type Particle,
} from '@/lib/motion';
import { useReducedMotion } from '@/lib/useMotion';
import { useAppState } from '@/state/AppState';
import type { RollRecord } from '@/storage/schema';

import { Gauge } from './Gauge';

/** The rarer tail of a roll when the result card calls it rare (the "Rare!" callout), else undefined. */
export function rareProbability(roll: RollRecord): number | undefined {
  const odds = rollOdds(
    roll.pool,
    roll.dice.map((die) => die.face),
  );
  const tails = (odds.kind === 'sum' ? [odds.total] : odds.symbols)
    .map(rarity)
    .filter((tail) => tail.rare)
    .map((tail) => tail.probability);
  return tails.length > 0 ? Math.min(...tails) : undefined;
}

interface Celebration {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

/** How long the whole celebration stays on screen. */
const DURATION = 1800;

/**
 * A rare roll's moment: a ring of light sweeps round the total, sparks burst from it, and the phone gives a distinct
 * buzz. It plays once per roll, only for the roll just made (`active`), only once a hidden roll is revealed, and not
 * at all with reduced motion. Decorative throughout: the "Rare!" callout carries the meaning in text.
 *
 * The Roll page mounts it with one line: `<RareCelebration roll={last} active={last.id === latestId} />`.
 */
export function RareCelebration({
  roll,
  active,
}: {
  roll: RollRecord | undefined;
  active: boolean;
}) {
  const app = useAppState();
  const reduced = useReducedMotion();
  const [celebration, setCelebration] = useState<Celebration>();
  const celebrated = useRef(new Set<string>());
  const visible = roll && (!roll.hidden || app.revealed.has(roll.id));
  const vibration = app.settings.vibration;

  useEffect(() => {
    if (!roll || !visible || !active || celebrated.current.has(roll.id)) return;
    const probability = rareProbability(roll);
    if (probability === undefined) return;
    celebrated.current.add(roll.id);
    if (reduced) return;
    if (vibration && typeof navigator.vibrate === 'function')
      navigator.vibrate(celebrationPattern(probability));
    // After the result has painted, so the burst starts where the total actually is.
    const frame = requestAnimationFrame(() => {
      const anchor =
        document.querySelector('[data-testid="roll-total"]') ??
        document.querySelector('[data-testid="rare-callout"]');
      if (!anchor) return;
      const box = anchor.getBoundingClientRect();
      setCelebration({
        id: roll.id,
        x: box.left + box.width / 2,
        y: box.top + box.height / 2,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [roll, visible, active, reduced, vibration]);

  useEffect(() => {
    if (!celebration) return;
    const timer = setTimeout(() => setCelebration(undefined), DURATION);
    return () => clearTimeout(timer);
  }, [celebration]);

  if (!celebration) return null;
  return createPortal(
    <div
      className="pointer-events-none fixed inset-0 z-50"
      aria-hidden="true"
      data-testid="rare-celebration"
      key={celebration.id}
    >
      <Sparks x={celebration.x} y={celebration.y} />
      <span
        className="celebrate-glow"
        style={{ left: celebration.x, top: celebration.y }}
      />
      <span
        className="celebrate-ring"
        style={{ left: celebration.x, top: celebration.y }}
      >
        <Gauge value={1} size={168} thickness={3} />
      </span>
    </div>,
    document.body,
  );
}

/** The burst, drawn on a canvas the size of the viewport; the loop ends as soon as the last spark has faded. */
function Sparks({ x, y }: { x: number; y: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = window.innerWidth;
    const height = window.innerHeight;
    element.width = Math.round(width * ratio);
    element.height = Math.round(height * ratio);
    context.scale(ratio, ratio);

    const styles = getComputedStyle(document.documentElement);
    const colours = ['--accent', '--accent-hover', '--series-2', '--series-3']
      .map((name) => styles.getPropertyValue(name).trim())
      .filter(Boolean);
    if (colours.length === 0) colours.push('#a1a1aa');
    let particles: Particle[] = burst(x, y, 72, colours.length);
    let last = performance.now();
    let frame = requestAnimationFrame(function draw(now) {
      // A hidden tab pauses requestAnimationFrame; clamp the gap so the sparks do not jump when it comes back.
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      particles = step(particles, dt);
      context.clearRect(0, 0, width, height);
      for (const particle of particles) {
        context.globalAlpha = particleAlpha(particle);
        context.fillStyle = colours[particle.colour];
        context.strokeStyle = colours[particle.colour];
        if (particle.spark) {
          context.lineWidth = particle.size * 0.6;
          context.lineCap = 'round';
          context.beginPath();
          context.moveTo(particle.x, particle.y);
          context.lineTo(
            particle.x - particle.vx * 0.03,
            particle.y - particle.vy * 0.03,
          );
          context.stroke();
        } else {
          context.save();
          context.translate(particle.x, particle.y);
          context.rotate(particle.angle);
          context.fillRect(
            -particle.size / 2,
            -particle.size / 2,
            particle.size,
            particle.size,
          );
          context.restore();
        }
      }
      if (particles.length > 0) frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, [x, y]);

  return <canvas ref={canvas} className="absolute inset-0 h-full w-full" />;
}

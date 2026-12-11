'use client';

import { useEffect, useRef } from 'react';

import { cryptoSource } from '@/engine/random';
import { EFFECTS, type EffectId } from '@/effects/registry';
import type { Burst, EffectRenderer, StageSize } from '@/effects/types';

/** The most device pixels per CSS pixel drawn: sharper is not visible at this speed, and costs battery. */
const MAX_PIXEL_RATIO = 2;
/** A frame longer than this (a stall, a background tab) is drawn as this long, so nothing jumps. */
const MAX_FRAME_SECONDS = 1 / 20;

/**
 * One canvas over the stage on which the theme's firing effect is drawn. The renderer is loaded when the effect is
 * chosen; the animation loop runs only while something is on screen and pauses while the page is hidden.
 * `round` changes once per result: that is when `bursts` go off.
 */
export function EffectCanvas({
  effect,
  bursts,
  round,
}: {
  effect: EffectId;
  bursts: readonly Burst[];
  round: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fireRef = useRef<(bursts: readonly Burst[]) => void>(() => undefined);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const source = cryptoSource();
    const random = () => source.nextUint32() / 2 ** 32;
    let renderer: EffectRenderer | undefined;
    let pending: Burst[] = [];
    let frame = 0;
    let last = 0;
    let disposed = false;
    let size: StageSize = { width: 0, height: 0 };

    const resize = () => {
      const ratio = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
      size = { width: canvas.clientWidth, height: canvas.clientHeight };
      canvas.width = Math.round(size.width * ratio);
      canvas.height = Math.round(size.height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const run = (now: number) => {
      frame = 0;
      if (!renderer) return;
      const dt = last ? Math.min(MAX_FRAME_SECONDS, (now - last) / 1000) : 0;
      last = now;
      ctx.clearRect(0, 0, size.width, size.height);
      const alive = renderer.draw(ctx, dt, size);
      canvas.dataset.firing = String(alive);
      if (alive && document.visibilityState === 'visible')
        frame = requestAnimationFrame(run);
    };
    const start = () => {
      if (frame || !renderer || document.visibilityState !== 'visible') return;
      last = 0;
      frame = requestAnimationFrame(run);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') start();
      else if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    fireRef.current = (next) => {
      if (!renderer) {
        pending = [...pending, ...next];
        return;
      }
      for (const burst of next) renderer.fire(burst, size);
      canvas.dataset.firing = 'true';
      start();
    };

    EFFECTS[effect].load().then(
      (create) => {
        if (disposed) return;
        renderer = create(random);
        canvas.dataset.effectReady = 'true';
        const queued = pending;
        pending = [];
        if (queued.length > 0) fireRef.current(queued);
      },
      (error: unknown) => {
        // A chunk that does not load (an old cached page after an update): the rings still show who won.
        console.warn('Firing effect not loaded:', error);
      },
    );

    return () => {
      disposed = true;
      fireRef.current = () => undefined;
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      ctx.clearRect(0, 0, size.width, size.height);
      delete canvas.dataset.firing;
      delete canvas.dataset.effectReady;
    };
  }, [effect]);

  useEffect(() => {
    if (bursts.length > 0) fireRef.current(bursts);
    // Fired once per round; the bursts of a round do not change while it shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
      data-testid="pick-effect"
      data-effect={effect}
    />
  );
}

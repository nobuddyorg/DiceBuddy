import { afterEach, describe, expect, it, vi } from 'vitest';

import { seededSource } from '@/engine/random';

import { glow, rgba } from './kit';
import {
  clearDeclaredEffects,
  declareEffect,
  DEFAULT_EFFECT,
  EFFECT_IDS,
  EFFECTS,
  isEffectId,
  lookOf,
  resolveEffect,
  type EffectId,
} from './registry';

afterEach(clearDeclaredEffects);

describe('choosing the effect', () => {
  it('matches the palettes and skins of today', () => {
    const expected: Record<string, EffectId> = {
      graphite: 'shockwave',
      midnight: 'starburst',
      aurora: 'ribbons',
      porcelain: 'confetti',
      mono: 'ripple',
    };
    for (const [palette, effect] of Object.entries(expected))
      expect(resolveEffect({ palette })).toBe(effect);
    expect(resolveEffect({ skin: 'dwarf' })).toBe('forge');
    expect(resolveEffect({ skin: 'elven' })).toBe('leaves');
    expect(resolveEffect({ skin: 'dragon' })).toBe('dragonfire');
    expect(resolveEffect({ skin: 'cosmic-horror' })).toBe('rift');
    expect(resolveEffect({ skin: 'Western' })).toBe('gunsmoke');
  });

  it('lets an explicit effect win over the skin, and the skin over the palette', () => {
    expect(
      resolveEffect({
        pickEffect: 'confetti',
        skin: 'dragon',
        palette: 'mono',
      }),
    ).toBe('confetti');
    expect(resolveEffect({ skin: 'dragon', palette: 'mono' })).toBe(
      'dragonfire',
    );
    expect(resolveEffect({ pickEffect: 'nonsense', palette: 'mono' })).toBe(
      'ripple',
    );
  });

  it('falls back to the default for anything it does not know', () => {
    expect(resolveEffect({})).toBe(DEFAULT_EFFECT);
    expect(resolveEffect({ palette: 'sepia', skin: 'pirate' })).toBe(
      DEFAULT_EFFECT,
    );
    expect(resolveEffect({ palette: null, skin: '' })).toBe(DEFAULT_EFFECT);
  });

  it('takes declarations from a theme registry, ahead of the built-in table', () => {
    declareEffect('Pirate', 'gunsmoke');
    declareEffect('aurora', 'leaves');
    expect(resolveEffect({ skin: 'pirate' })).toBe('gunsmoke');
    expect(resolveEffect({ palette: 'aurora' })).toBe('leaves');
    expect(() => declareEffect('x', 'laser' as EffectId)).toThrow(RangeError);
  });

  it('reads the look from the attributes on <html>', () => {
    const attributes: Record<string, string> = {
      'data-palette': 'midnight',
      'data-skin': 'elven',
    };
    const element = {
      getAttribute: (name: string) => attributes[name] ?? null,
    };
    expect(lookOf(element)).toEqual({
      pickEffect: null,
      skin: 'elven',
      palette: 'midnight',
    });
    expect(resolveEffect(lookOf(element))).toBe('leaves');
  });

  it('knows its own ids', () => {
    expect(EFFECT_IDS.every(isEffectId)).toBe(true);
    expect(isEffectId('laser')).toBe(false);
    expect(isEffectId(3)).toBe(false);
    for (const id of EFFECT_IDS) expect(EFFECTS[id].id).toBe(id);
  });
});

/** A 2D context that accepts every call and records nothing: enough to run a renderer. */
function fakeContext(): CanvasRenderingContext2D {
  const gradient = { addColorStop: () => undefined };
  const target: Record<string | symbol, unknown> = {};
  return new Proxy(target, {
    get(object, key) {
      if (key in object) return object[key];
      if (key === 'createRadialGradient' || key === 'createLinearGradient')
        return () => gradient;
      return () => undefined;
    },
    set(object, key, value) {
      object[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

describe('every effect', () => {
  const size = { width: 400, height: 700 };

  it.each(EFFECT_IDS)(
    '%s loads, fires, animates and comes to rest',
    async (id) => {
      const create = await EFFECTS[id].load();
      const source = seededSource(1);
      const renderer = create(() => source.nextUint32() / 2 ** 32);
      const ctx = fakeContext();
      // Nothing fired: nothing to draw.
      expect(renderer.draw(ctx, 1 / 60, size)).toBe(false);
      renderer.fire({ x: 200, y: 600, colour: '#ff5a5f', power: 1 }, size);
      renderer.fire({ x: 380, y: 100, colour: '#4d8dff', power: 0.45 }, size);
      let frames = 0;
      while (renderer.draw(ctx, 1 / 60, size)) {
        frames++;
        expect(frames).toBeLessThan(60 * 6);
      }
      // A spectacle, not a flicker – and over within a few seconds.
      expect(frames).toBeGreaterThan(30);
      expect(ctx.globalCompositeOperation).not.toBe('lighter');
    },
  );
});

describe('rgba', () => {
  it('turns hex colours into rgba with a clamped alpha', () => {
    expect(rgba('#ff0080', 0.5)).toBe('rgba(255, 0, 128, 0.500)');
    expect(rgba('#fff', 2)).toBe('rgba(255, 255, 255, 1.000)');
    expect(rgba('#000000', -1)).toBe('rgba(0, 0, 0, 0.000)');
    expect(rgba('tomato', 0.5)).toBe('tomato');
  });
});

describe('glow', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('stamps a cached sprite per colour where an offscreen canvas exists', () => {
    const made: number[] = [];
    class FakeOffscreenCanvas {
      constructor(width: number) {
        made.push(width);
      }
      getContext() {
        return fakeContext();
      }
    }
    vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
    const drawn: unknown[][] = [];
    const ctx = fakeContext();
    ctx.drawImage = (...args: unknown[]) => {
      drawn.push(args);
    };
    ctx.globalAlpha = 0.5;
    glow(ctx, 10, 20, 5, '#123456', 0.8);
    glow(ctx, 30, 40, 2, '#123456', 2);
    glow(ctx, 30, 40, 0, '#123456', 1);
    expect(made).toHaveLength(1);
    expect(drawn.map((args) => args.slice(1))).toEqual([
      [5, 15, 10, 10],
      [28, 38, 4, 4],
    ]);
    // The caller's alpha is left as it was.
    expect(ctx.globalAlpha).toBe(0.5);
  });

  it('paints a gradient where no sprite can be made', () => {
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext() {
          return null;
        }
      },
    );
    const ctx = fakeContext();
    let filled = 0;
    ctx.fill = () => {
      filled++;
    };
    glow(ctx, 0, 0, 4, '#fedcba', 0.5);
    expect(filled).toBe(1);
  });
});

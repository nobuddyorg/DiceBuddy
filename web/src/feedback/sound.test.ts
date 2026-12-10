import { describe, expect, it, vi } from 'vitest';

import { SOUND_PACKS } from './packs';
import { MAX_IMPACTS, rollPlan } from './plan';
import {
  createSoundEngine,
  MAX_ACTIVE_VOICES,
  type AudioContextLike,
  type SoundEnvironment,
} from './sound';
import { seeded } from './synth';

class FakeParam {
  value = 0;
  readonly targets: number[] = [];
  setTargetAtTime(value: number) {
    this.targets.push(value);
    this.value = value;
  }
}

class FakeNode {
  readonly outputs: FakeNode[] = [];
  connect<T extends FakeNode>(target: T): T {
    this.outputs.push(target);
    return target;
  }
  disconnect() {}
}

class FakeSource extends FakeNode {
  buffer: unknown;
  readonly playbackRate = new FakeParam();
  onended: (() => void) | null = null;
  startedAt: number | undefined;
  start(when: number) {
    this.startedAt = when;
  }
}

class FakePanner extends FakeNode {
  readonly pan = new FakeParam();
}

class FakeGain extends FakeNode {
  readonly gain = new FakeParam();
}

class FakeFilter extends FakeNode {
  type = '';
  readonly frequency = new FakeParam();
  readonly Q = new FakeParam();
}

class FakeCompressor extends FakeNode {
  readonly threshold = new FakeParam();
  readonly knee = new FakeParam();
  readonly ratio = new FakeParam();
  readonly attack = new FakeParam();
  readonly release = new FakeParam();
}

function fakeContext(state: AudioContextState = 'running') {
  const sources: FakeSource[] = [];
  const panners: FakePanner[] = [];
  const gains: FakeGain[] = [];
  const compressors: FakeCompressor[] = [];
  const context = {
    currentTime: 2,
    sampleRate: 48000,
    state,
    destination: new FakeNode(),
    resume: vi.fn(async () => {
      context.state = 'running';
    }),
    createBuffer: vi.fn((_channels: number, length: number) => ({
      length,
      copyToChannel: () => undefined,
    })),
    createBufferSource: () => {
      const source = new FakeSource();
      sources.push(source);
      return source;
    },
    createBiquadFilter: () => new FakeFilter(),
    createGain: () => {
      const gain = new FakeGain();
      gains.push(gain);
      return gain;
    },
    createStereoPanner: () => {
      const panner = new FakePanner();
      panners.push(panner);
      return panner;
    },
    createDynamicsCompressor: () => {
      const compressor = new FakeCompressor();
      compressors.push(compressor);
      return compressor;
    },
  };
  return {
    context,
    sources,
    panners,
    gains,
    compressors,
    asContext: context as unknown as AudioContextLike,
  };
}

function setup(
  options: {
    state?: AudioContextState;
    hidden?: boolean;
    gesture?: boolean;
  } = {},
) {
  const fake = fakeContext(options.state);
  const flags = {
    hidden: options.hidden ?? false,
    gesture: options.gesture ?? true,
  };
  const gestureListeners: (() => void)[] = [];
  const createContext = vi.fn(() => fake.asContext);
  const environment: SoundEnvironment = {
    createContext,
    hidden: () => flags.hidden,
    gestureActive: () => flags.gesture,
    onGesture: (listener) => gestureListeners.push(listener),
    random: seeded(42),
  };
  const engine = createSoundEngine(environment);
  return { ...fake, flags, engine, createContext, gestureListeners };
}

describe('sound engine', () => {
  it('schedules every planned impact on the audio clock, panned within the stereo field', () => {
    const { engine, sources, panners } = setup();
    engine.configure({ pack: 'wood' });
    const plan = engine.playRoll(4);
    expect(plan.impacts.length).toBeGreaterThan(4);
    expect(sources).toHaveLength(plan.impacts.length);
    sources.forEach((source, index) =>
      expect(source.startedAt).toBeCloseTo(2.01 + plan.impacts[index].time),
    );
    expect(panners.map((panner) => panner.pan.value)).toEqual(
      plan.impacts.map((impact) => impact.pan),
    );
  });

  it('builds one context with one volume and a limiter before the speakers', () => {
    const { engine, createContext, compressors, context, gains } = setup();
    engine.playRoll(2);
    engine.playRoll(5);
    expect(createContext).toHaveBeenCalledTimes(1);
    expect(compressors).toHaveLength(1);
    const [limiter] = compressors;
    expect(limiter.outputs).toEqual([context.destination]);
    expect(limiter.ratio.value).toBe(20);
    expect(limiter.threshold.value).toBeLessThan(0);
    // The first gain made is the volume, feeding the limiter.
    expect(gains[0].outputs).toEqual([limiter]);
    expect(gains[0].gain.value).toBe(0.8);
  });

  it('renders each take once and replays it', () => {
    const { engine, context } = setup();
    engine.configure({ pack: 'glass' });
    for (let i = 0; i < 5; i++) engine.playRoll(6);
    // At most three takes for each of the two contacts.
    expect(context.createBuffer.mock.calls.length).toBeLessThanOrEqual(6);
  });

  it('plays nothing for the silent pack or with sound off, but still plans the bounces for the haptics', () => {
    const { engine, sources } = setup();
    engine.configure({ pack: 'silent' });
    expect(engine.playRoll(3).impacts.length).toBeGreaterThan(0);
    engine.configure({ pack: 'wood', enabled: false });
    expect(engine.playRoll(3).impacts.length).toBeGreaterThan(0);
    expect(engine.playImpact({ velocity: 1 })).toBe(false);
    expect(engine.playCue('max')).toBe(false);
    expect(sources).toHaveLength(0);
  });

  it('plays nothing while the tab is hidden', () => {
    const { engine, sources, createContext } = setup({ hidden: true });
    engine.playRoll(3);
    expect(engine.playImpact({ velocity: 1 })).toBe(false);
    expect(sources).toHaveLength(0);
    expect(createContext).not.toHaveBeenCalled();
  });

  it('makes no context before the first gesture', () => {
    const { engine, createContext } = setup({ gesture: false });
    engine.playRoll(3);
    expect(createContext).not.toHaveBeenCalled();
  });

  it('resumes a suspended context only from a gesture, and schedules nothing it could not resume', () => {
    const { engine, context, sources, flags, gestureListeners } = setup({
      state: 'suspended',
    });
    engine.unlock();
    expect(context.resume).toHaveBeenCalledTimes(1);
    context.state = 'suspended';
    flags.gesture = false;
    engine.playRoll(3);
    expect(context.resume).toHaveBeenCalledTimes(1);
    expect(sources).toHaveLength(0);
    // The next tap anywhere resumes it.
    expect(gestureListeners).toHaveLength(1);
    flags.gesture = true;
    gestureListeners[0]();
    expect(context.resume).toHaveBeenCalledTimes(2);
  });

  it('caps the voices sounding at once and frees them when they end', () => {
    const { engine, sources } = setup();
    for (let i = 0; i < MAX_ACTIVE_VOICES + 20; i++)
      engine.playImpact({ material: 'wood', velocity: 0.8 });
    expect(sources).toHaveLength(MAX_ACTIVE_VOICES);
    sources[0].onended?.();
    expect(engine.playImpact({ material: 'wood', velocity: 0.8 })).toBe(true);
    expect(sources).toHaveLength(MAX_ACTIVE_VOICES + 1);
  });

  it('takes a physics impact as given: material, speed and pan, the pan clamped', () => {
    const { engine, sources, panners } = setup();
    expect(
      engine.playImpact({
        material: 'metal',
        velocity: 0.5,
        pan: -3,
        delay: 0.1,
      }),
    ).toBe(true);
    expect(panners[0].pan.value).toBe(-1);
    expect(sources[0].startedAt).toBeCloseTo(2.105);
    engine.playImpact({ velocity: 0.5, pan: 0.4, pitch: 9 });
    expect(panners[1].pan.value).toBe(0.4);
    expect(sources[1].playbackRate.value).toBe(2);
  });

  it('follows the volume, clamped to 0–1', () => {
    const { engine, gains } = setup();
    engine.playRoll(1);
    engine.configure({ volume: 0.3 });
    expect(gains[0].gain.value).toBe(0.3);
    engine.configure({ volume: 7 });
    expect(engine.config.volume).toBe(1);
  });

  it('plays a cue after the given delay, quieter than the clatter', () => {
    const { engine, sources, gains } = setup();
    expect(engine.playCue('rare', 0.5)).toBe(true);
    expect(sources[0].startedAt).toBeCloseTo(2.51);
    expect(gains[gains.length - 1].gain.value).toBeLessThan(0.5);
  });

  it('works without a stereo panner (older Safari)', () => {
    const fake = setup();
    delete (fake.context as { createStereoPanner?: unknown })
      .createStereoPanner;
    expect(fake.engine.playImpact({ velocity: 1 })).toBe(true);
  });

  it('plays the roll of the old API: dice count in, the configured pack out', () => {
    const { engine, sources } = setup();
    const plan = engine.playRoll(100);
    expect(plan.impacts.length).toBeLessThanOrEqual(MAX_IMPACTS);
    expect(sources.length).toBe(plan.impacts.length);
    expect(rollPlan(0, SOUND_PACKS.classic, Math.random).impacts).toEqual([]);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';

import { SOUND_PACKS } from './packs';
import { cueNotes, hapticPattern, MAX_IMPACTS, rollPlan } from './plan';
import {
  browserEnvironment,
  createSoundEngine,
  hapticsSupported,
  impactPlan,
  impactVibration,
  MAX_ACTIVE_VOICES,
  MAX_SOUNDED_IMPACTS,
  prefersReducedMotion,
  vibrate,
  type AudioContextLike,
  type SoundEnvironment,
} from './sound';
import { renderCue, renderImpact, seeded } from './synth';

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
  disconnect(target?: FakeNode) {
    if (target) this.outputs.splice(this.outputs.indexOf(target), 1);
  }
}

/** A MediaStreamAudioDestinationNode: a node with the stream it fills. */
class FakeTap extends FakeNode {
  readonly stream = { id: 'clip-sound' };
}

/** Gives a fake context the stream destination only a real AudioContext has. */
function withTaps(context: object): FakeTap[] {
  const taps: FakeTap[] = [];
  Object.assign(context, {
    createMediaStreamDestination: () => {
      const tap = new FakeTap();
      taps.push(tap);
      return tap;
    },
  });
  return taps;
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

/** A buffer as the engine fills it: one channel, its samples kept for the test to read. */
interface FakeBuffer {
  readonly length: number;
  samples?: Float32Array;
  copyToChannel(samples: Float32Array, channel: number): void;
}

function fakeContext(state: AudioContextState = 'running', sampleRate = 48000) {
  const sources: FakeSource[] = [];
  const panners: FakePanner[] = [];
  const gains: FakeGain[] = [];
  const filters: FakeFilter[] = [];
  const compressors: FakeCompressor[] = [];
  const context = {
    currentTime: 2,
    sampleRate,
    state,
    destination: new FakeNode(),
    resume: vi.fn(async () => {
      context.state = 'running';
    }) as (() => Promise<void>) | undefined,
    createBuffer: vi.fn((_channels: number, length: number): FakeBuffer => ({
      length,
      copyToChannel(samples) {
        this.samples = samples.slice();
      },
    })),
    createBufferSource: () => {
      const source = new FakeSource();
      sources.push(source);
      return source;
    },
    createBiquadFilter: () => {
      const filter = new FakeFilter();
      filters.push(filter);
      return filter;
    },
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
    filters,
    compressors,
    asContext: context as unknown as AudioContextLike,
  };
}

function setup(
  options: {
    state?: AudioContextState;
    hidden?: boolean;
    gesture?: boolean;
    sampleRate?: number;
    random?: () => number;
    noContext?: boolean;
  } = {},
) {
  const fake = fakeContext(options.state, options.sampleRate);
  const flags = {
    hidden: options.hidden ?? false,
    gesture: options.gesture ?? true,
  };
  const gestureListeners: (() => void)[] = [];
  const createContext = vi.fn(() =>
    options.noContext ? undefined : fake.asContext,
  );
  const environment: SoundEnvironment = {
    createContext,
    hidden: () => flags.hidden,
    gestureActive: () => flags.gesture,
    onGesture: (listener) => gestureListeners.push(listener),
    random: options.random ?? seeded(42),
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

  it('schedules the 3D touch-downs ahead through their own output, which a skip disconnects', () => {
    const { engine, sources, gains } = setup();
    const stop = engine.playImpacts([
      { velocity: 1, delay: 0.3, pan: 0.5 },
      { velocity: 0.4, delay: 0.6 },
    ]);
    expect(sources.map((source) => source.startedAt)).toEqual([
      expect.closeTo(2.305),
      expect.closeTo(2.605),
    ]);
    // The volume first, then this throw's own output feeding it.
    const output = gains[1];
    expect(output.outputs).toEqual([gains[0]]);
    const disconnect = vi.spyOn(output, 'disconnect');
    stop();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('schedules no touch-downs with sound off, none given, or no context to play them in', () => {
    const { engine, sources } = setup();
    engine.playImpacts([])();
    engine.configure({ enabled: false });
    engine.playImpacts([{ velocity: 1 }])();
    expect(sources).toHaveLength(0);
    const hidden = setup({ hidden: true });
    hidden.engine.playImpacts([{ velocity: 1 }])();
    expect(hidden.sources).toHaveLength(0);
  });

  it('plays the roll of the old API: dice count in, the configured pack out', () => {
    const { engine, sources } = setup();
    const plan = engine.playRoll(100);
    expect(plan.impacts.length).toBeLessThanOrEqual(MAX_IMPACTS);
    expect(sources.length).toBe(plan.impacts.length);
    expect(rollPlan(0, SOUND_PACKS.classic, Math.random).impacts).toEqual([]);
  });
});

describe('sound engine, voice by voice', () => {
  const RATE = 48000;
  const samplesOf = (source: FakeSource) =>
    (source.buffer as FakeBuffer).samples;

  it('leaves a running context alone, and copes with one that cannot resume', () => {
    const running = setup();
    running.engine.unlock();
    running.gestureListeners[0]();
    expect(running.context.resume).not.toHaveBeenCalled();
    const old = setup({ state: 'suspended' });
    old.context.resume = undefined;
    expect(() => old.engine.unlock()).not.toThrow();
    expect(() => old.gestureListeners[0]()).not.toThrow();
  });

  it('plays nothing where no context can be made, and tries again next time', () => {
    const { engine, createContext } = setup({ noContext: true });
    expect(engine.playRoll(3).impacts.length).toBeGreaterThan(0);
    expect(engine.playImpact({ velocity: 1 })).toBe(false);
    expect(engine.playCue('max')).toBe(false);
    engine.playImpacts([{ velocity: 1 }])();
    expect(createContext).toHaveBeenCalledTimes(4);
  });

  it('keeps playing in a running context once the gesture is over', () => {
    const { engine, sources, flags } = setup();
    engine.unlock();
    flags.gesture = false;
    expect(engine.playImpact({ velocity: 1 })).toBe(true);
    expect(sources).toHaveLength(1);
  });

  it('plays nothing, and makes no context, once the tab is hidden', () => {
    const { engine, sources, flags, gains } = setup();
    engine.unlock();
    flags.hidden = true;
    expect(engine.playImpact({ velocity: 1 })).toBe(false);
    expect(engine.playCue('max')).toBe(false);
    expect(() => engine.playImpacts([{ velocity: 1 }])()).not.toThrow();
    expect(sources).toHaveLength(0);
    // The volume, and no throw's own output.
    expect(gains).toHaveLength(1);
  });

  it('renders a take per pack, contact and take, and replays it', () => {
    const { engine, sources, context } = setup({ random: () => 0 });
    engine.configure({ pack: 'wood' });
    engine.playImpact({ velocity: 1 });
    engine.playImpact({ velocity: 1, contact: 'surface' });
    engine.playImpacts([{ velocity: 1 }]);
    expect(context.createBuffer).toHaveBeenCalledTimes(1);
    expect(sources[1].buffer).toBe(sources[0].buffer);
    expect(sources[2].buffer).toBe(sources[0].buffer);
    expect(samplesOf(sources[0])).toEqual(
      renderImpact(SOUND_PACKS.wood, 'surface', 0, RATE),
    );
    engine.playImpact({ velocity: 1, contact: 'die' });
    expect(samplesOf(sources[3])).toEqual(
      renderImpact(SOUND_PACKS.wood, 'die', 0, RATE),
    );
    engine.playImpact({ velocity: 1, material: 'glass' });
    expect(samplesOf(sources[4])).toEqual(
      renderImpact(SOUND_PACKS.glass, 'surface', 0, RATE),
    );
    expect(context.createBuffer).toHaveBeenCalledTimes(3);
    expect(context.createBuffer).toHaveBeenLastCalledWith(
      1,
      renderImpact(SOUND_PACKS.glass, 'surface', 0, RATE).length,
      RATE,
    );
  });

  it('picks one of the three takes at random', () => {
    const { engine, sources } = setup({ random: () => 0.9 });
    engine.playImpact({ velocity: 1, material: 'stone' });
    engine.playImpacts([{ velocity: 1, material: 'stone', contact: 'die' }]);
    expect(samplesOf(sources[0])).toEqual(
      renderImpact(SOUND_PACKS.stone, 'surface', 2, RATE),
    );
    expect(samplesOf(sources[1])).toEqual(
      renderImpact(SOUND_PACKS.stone, 'die', 2, RATE),
    );
  });

  it('plays no voice for the silent pack’s material', () => {
    const { engine, sources, context } = setup();
    expect(engine.playImpact({ velocity: 1, material: 'silent' })).toBe(false);
    expect(engine.playImpact({ velocity: 1, material: 'silent' })).toBe(false);
    expect(sources).toHaveLength(0);
    expect(context.createBuffer).not.toHaveBeenCalled();
  });

  it('says so when the voices are all taken', () => {
    const { engine } = setup();
    for (let i = 0; i < MAX_ACTIVE_VOICES; i++)
      expect(engine.playImpact({ velocity: 0.8 })).toBe(true);
    expect(engine.playImpact({ velocity: 0.8 })).toBe(false);
  });

  it('runs each voice through a low-pass that darkens a soft hit, its level and its pan, into the volume', () => {
    const { engine, sources, filters, gains, panners } = setup();
    engine.playImpact({ material: 'wood', velocity: 0.5, pan: 0.25 });
    const [source] = sources;
    const [tone] = filters;
    const [volume, level] = gains;
    const [panner] = panners;
    expect(source.outputs).toEqual([tone]);
    expect(tone.outputs).toEqual([level]);
    expect(level.outputs).toEqual([panner]);
    expect(panner.outputs).toEqual([volume]);
    expect(tone.type).toBe('lowpass');
    expect(tone.Q.value).toBe(0.5);
    expect(tone.frequency.value).toBeCloseTo(
      7000 * (0.3 + 0.7 * 0.5 ** 0.7),
      9,
    );
    expect(level.gain.value).toBeCloseTo(0.32 * 0.5 ** 1.5, 12);
    expect(panner.pan.value).toBe(0.25);
  });

  it('keeps the low-pass under 0.45 of the sample rate', () => {
    const { engine, filters } = setup({ sampleRate: 22050 });
    engine.playImpact({ material: 'glass', velocity: 1 });
    expect(filters[0].frequency.value).toBeCloseTo(9922.5, 9);
  });

  it('runs into the volume straight without a stereo panner', () => {
    const fake = setup();
    delete (fake.context as { createStereoPanner?: unknown })
      .createStereoPanner;
    fake.engine.playImpact({ velocity: 1 });
    expect(fake.gains[1].outputs).toEqual([fake.gains[0]]);
  });

  it('lets go of a voice when it ends', () => {
    const { engine, sources } = setup();
    engine.playImpact({ velocity: 1 });
    const disconnect = vi.spyOn(sources[0], 'disconnect');
    sources[0].onended?.();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('plays an impact in the configured pack, unless it names its own', () => {
    const { engine, gains, sources } = setup();
    engine.configure({ pack: 'felt' });
    engine.playImpact({ velocity: 1 });
    engine.playImpact({ velocity: 1, material: 'metal' });
    expect(gains[1].gain.value).toBe(SOUND_PACKS.felt.gain);
    expect(gains[2].gain.value).toBe(SOUND_PACKS.metal.gain);
    // Unpitched, centred, now.
    expect(sources[0].playbackRate.value).toBe(1);
    expect(sources[0].startedAt).toBeCloseTo(2.005, 12);
    expect(engine.playImpact({ velocity: 1, delay: -1 })).toBe(true);
    expect(sources[2].startedAt).toBeCloseTo(2.005, 12);
  });

  it('sets the volume before a context exists, and follows it after', () => {
    const { engine, gains } = setup();
    engine.configure({ volume: 0.3 });
    engine.unlock();
    expect(gains[0].gain.value).toBe(0.3);
    engine.configure({ volume: 0.6 });
    expect(gains[0].gain.targets).toEqual([0.6]);
    engine.configure({ volume: -2 });
    expect(engine.config.volume).toBe(0);
    engine.configure({ volume: Number.NaN });
    expect(engine.config.volume).toBe(0);
  });

  it('plays each 3D touch-down as given, in its material, speed, pan, pitch and contact', () => {
    const { engine, sources, gains, panners } = setup({ random: () => 0 });
    engine.configure({ pack: 'wood' });
    engine.playImpacts([
      { velocity: 0.5, pan: 0.5, pitch: 1.5, material: 'glass', delay: 0.2 },
      { velocity: 1, contact: 'die', delay: -0.1 },
    ]);
    expect(gains[2].gain.value).toBeCloseTo(0.19 * 0.5 ** 1.5, 12);
    expect(gains[3].gain.value).toBe(0.32);
    expect(panners.map((panner) => panner.pan.value)).toEqual([0.5, 0]);
    expect(sources.map((source) => source.playbackRate.value)).toEqual([
      1.5, 1,
    ]);
    expect(sources.map((source) => source.startedAt)).toEqual([
      expect.closeTo(2.205, 12),
      expect.closeTo(2.005, 12),
    ]);
    expect(samplesOf(sources[0])).toEqual(
      renderImpact(SOUND_PACKS.glass, 'surface', 0, RATE),
    );
    expect(samplesOf(sources[1])).toEqual(
      renderImpact(SOUND_PACKS.wood, 'die', 0, RATE),
    );
  });

  it('wakes no context for a throw with nothing to sound', () => {
    const { engine, createContext } = setup();
    engine.playImpacts([]);
    engine.configure({ pack: 'silent' });
    engine.playRoll(5);
    expect(createContext).not.toHaveBeenCalled();
  });

  it('levels each impact of a roll by its speed and the handful’s headroom', () => {
    const { engine, gains, sources } = setup();
    engine.configure({ pack: 'stone' });
    const plan = engine.playRoll(6);
    expect(gains.slice(1).map((gain) => gain.gain.value)).toEqual(
      plan.impacts.map((impact): unknown =>
        expect.closeTo(0.3 * plan.level * impact.velocity ** 1.5, 12),
      ),
    );
    expect(sources.map((source) => source.playbackRate.value)).toEqual(
      plan.impacts.map((impact) => impact.pitch),
    );
  });

  it('plays no cue in the silent pack', () => {
    const { engine, sources } = setup();
    engine.configure({ pack: 'silent' });
    expect(engine.playCue('rare')).toBe(false);
    expect(sources).toHaveLength(0);
  });

  it('renders each cue once, quietly into the volume, and lets go of it when it ends', () => {
    const { engine, sources, gains, context } = setup();
    expect(engine.playCue('max')).toBe(true);
    expect(engine.playCue('max', -1)).toBe(true);
    expect(engine.playCue('min')).toBe(true);
    expect(context.createBuffer).toHaveBeenCalledTimes(2);
    expect(sources[1].buffer).toBe(sources[0].buffer);
    expect(samplesOf(sources[0])).toEqual(renderCue(cueNotes('max'), RATE));
    expect(samplesOf(sources[2])).toEqual(renderCue(cueNotes('min'), RATE));
    expect(sources.map((source) => source.startedAt)).toEqual([
      expect.closeTo(2.01, 12),
      expect.closeTo(2.01, 12),
      expect.closeTo(2.01, 12),
    ]);
    const [volume, cue] = gains;
    expect(sources[0].outputs).toEqual([cue]);
    expect(cue.outputs).toEqual([volume]);
    expect(cue.gain.value).toBe(0.12);
    const disconnect = vi.spyOn(sources[0], 'disconnect');
    sources[0].onended?.();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});

describe('recording the sound', () => {
  it('copies the limited output into a stream as well as to the speakers, until stopped', () => {
    const { engine, compressors, context } = setup();
    const taps = withTaps(context);
    const capture = engine.capture()!;
    expect(taps).toHaveLength(1);
    expect(capture.stream).toBe(taps[0].stream);
    const [limiter] = compressors;
    expect(limiter.outputs).toEqual([context.destination, taps[0]]);
    capture.stop();
    expect(limiter.outputs).toEqual([context.destination]);
    // A second recording has a stream of its own, on the same chain.
    engine.capture();
    expect(taps).toHaveLength(2);
    expect(compressors).toHaveLength(1);
    expect(limiter.outputs).toEqual([context.destination, taps[1]]);
  });

  it('records nothing while sound is off', () => {
    const { engine, context, createContext } = setup();
    const taps = withTaps(context);
    engine.configure({ enabled: false });
    expect(engine.capture()).toBeUndefined();
    expect(createContext).not.toHaveBeenCalled();
    expect(taps).toHaveLength(0);
  });

  it('records nothing without a context, or where the context cannot make a stream', () => {
    expect(setup({ noContext: true }).engine.capture()).toBeUndefined();
    expect(setup({ gesture: false }).engine.capture()).toBeUndefined();
    const { engine, compressors, context } = setup();
    expect(engine.capture()).toBeUndefined();
    expect(compressors[0].outputs).toEqual([context.destination]);
  });
});

describe('the page’s environment', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  class FakeAudioContext {
    constructor(readonly options: unknown) {}
  }

  it('makes an interactive AudioContext where the browser has one', () => {
    vi.stubGlobal('window', { AudioContext: FakeAudioContext });
    vi.stubGlobal('AudioContext', FakeAudioContext);
    expect(browserEnvironment().createContext()).toEqual(
      new FakeAudioContext({ latencyHint: 'interactive' }),
    );
  });

  it('makes no context without a window, without Web Audio, or when the browser refuses', () => {
    vi.stubGlobal('window', undefined);
    expect(browserEnvironment().createContext()).toBeUndefined();
    vi.stubGlobal('window', {});
    vi.stubGlobal('AudioContext', FakeAudioContext);
    expect(browserEnvironment().createContext()).toBeUndefined();
    class Refusing {
      constructor() {
        throw new Error('no audio device');
      }
    }
    vi.stubGlobal('window', { AudioContext: Refusing });
    vi.stubGlobal('AudioContext', Refusing);
    expect(browserEnvironment().createContext()).toBeUndefined();
  });

  it('is hidden only while the document says so', () => {
    vi.stubGlobal('document', undefined);
    expect(browserEnvironment().hidden()).toBe(false);
    vi.stubGlobal('document', { visibilityState: 'visible' });
    expect(browserEnvironment().hidden()).toBe(false);
    vi.stubGlobal('document', { visibilityState: 'hidden' });
    expect(browserEnvironment().hidden()).toBe(true);
  });

  it('reads a gesture from the user activation, and assumes one where the browser cannot tell', () => {
    vi.stubGlobal('navigator', undefined);
    expect(browserEnvironment().gestureActive()).toBe(false);
    vi.stubGlobal('navigator', { userActivation: { isActive: false } });
    expect(browserEnvironment().gestureActive()).toBe(false);
    vi.stubGlobal('navigator', { userActivation: { isActive: true } });
    expect(browserEnvironment().gestureActive()).toBe(true);
    vi.stubGlobal('navigator', {});
    expect(browserEnvironment().gestureActive()).toBe(true);
  });

  it('listens for every kind of gesture, early and passively', () => {
    const addEventListener = vi.fn();
    vi.stubGlobal('window', { addEventListener });
    const listener = () => undefined;
    browserEnvironment().onGesture?.(listener);
    const options = { capture: true, passive: true };
    expect(addEventListener.mock.calls).toEqual([
      ['pointerdown', listener, options],
      ['keydown', listener, options],
      ['touchend', listener, options],
    ]);
  });

  it('draws from Math.random', () => {
    expect(browserEnvironment().random).toBe(Math.random);
  });

  it('vibrates along with a roll where it can, never while hidden', () => {
    const plan = rollPlan(3, SOUND_PACKS.wood, seeded(5));
    const pattern = hapticPattern(plan.impacts);
    expect(pattern.length).toBeGreaterThan(0);
    vi.stubGlobal('document', { visibilityState: 'visible' });
    vi.stubGlobal('navigator', undefined);
    expect(hapticsSupported()).toBe(false);
    expect(() => vibrate(plan)).not.toThrow();
    vi.stubGlobal('navigator', { vibrate: true });
    expect(hapticsSupported()).toBe(false);
    expect(() => vibrate(plan)).not.toThrow();
    const buzz = vi.fn();
    vi.stubGlobal('navigator', { vibrate: buzz });
    expect(hapticsSupported()).toBe(true);
    vibrate(plan);
    expect(buzz.mock.calls).toEqual([[pattern]]);
    vibrate({ impacts: [], level: 1, end: 0 });
    expect(buzz).toHaveBeenCalledTimes(1);
    vi.stubGlobal('document', { visibilityState: 'hidden' });
    vibrate(plan);
    expect(buzz).toHaveBeenCalledTimes(1);
  });

  it('reads the reduced-motion preference', () => {
    vi.stubGlobal('window', undefined);
    expect(prefersReducedMotion()).toBe(false);
    const matchMedia = vi.fn((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
    }));
    vi.stubGlobal('window', { matchMedia });
    expect(prefersReducedMotion()).toBe(true);
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    expect(prefersReducedMotion()).toBe(false);
  });

  /** The page's engine over a fake context, fresh for each test (the engine is made once per page). */
  async function pageEngine() {
    const fake = fakeContext();
    vi.stubGlobal('window', {
      AudioContext: class {},
      addEventListener: () => undefined,
    });
    vi.stubGlobal(
      'AudioContext',
      vi.fn(function () {
        return fake.context;
      }),
    );
    vi.stubGlobal('document', { visibilityState: 'visible' });
    vi.stubGlobal('navigator', { userActivation: { isActive: true } });
    return { ...fake, sound: await import('./sound') };
  }

  it('keeps one engine for the page', async () => {
    const { sound } = await pageEngine();
    const engine = sound.soundEngine();
    expect(engine.config.pack).toBe('classic');
    expect(sound.soundEngine()).toBe(engine);
  });

  it('plays the old API’s roll, a single impact and the 3D touch-downs on the page’s engine', async () => {
    const { sound, sources, panners, gains } = await pageEngine();
    const plan = sound.playRollSound(2);
    expect(plan.impacts.length).toBeGreaterThan(1);
    expect(sources).toHaveLength(plan.impacts.length);
    expect(sound.playImpact({ velocity: 1 })).toBe(true);
    expect(sources).toHaveLength(plan.impacts.length + 1);
    sources.length = 0;
    panners.length = 0;
    const stop = sound.playImpactSound([
      { time: 0.4, strength: 0.5, pan: -0.5 },
      { time: 0.1, strength: 1 },
    ]);
    expect(sources.map((source) => source.startedAt)).toEqual([
      expect.closeTo(2.105, 12),
      expect.closeTo(2.405, 12),
    ]);
    expect(panners.map((panner) => panner.pan.value)).toEqual([0, -0.5]);
    const output = gains.at(-3)!;
    const disconnect = vi.spyOn(output, 'disconnect');
    stop();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('records the page’s sound on the page’s engine', async () => {
    const { sound, context } = await pageEngine();
    const taps = withTaps(context);
    const capture = sound.captureSound();
    expect(capture?.stream).toBe(taps[0].stream);
  });
});

describe('3D touch-downs', () => {
  it('merges hits too close to tell apart into one harder hit', () => {
    const plan = impactPlan([
      { time: 0.3, strength: 0.6, pan: -0.5 },
      { time: 0.305, strength: 0.6 },
      { time: 0.55, strength: 0.4 },
      { time: 0.1, strength: 0.2 },
    ]);
    expect(plan.map((hit) => hit.time)).toEqual([0.1, 0.3, 0.55]);
    expect(plan[1].strength).toBeCloseTo(0.9, 9);
    expect(plan[1].pan).toBe(-0.5);
    expect(plan[0].strength).toBeLessThan(plan[2].strength);
    expect(
      impactPlan([
        { time: 0, strength: 1 },
        { time: 0.001, strength: 1 },
      ])[0].strength,
    ).toBe(1);
  });

  it('merges into the latest hit only, and tells hits 12 ms apart apart', () => {
    expect(
      impactPlan([
        { time: 0, strength: 0.2 },
        { time: 0.1, strength: 0.2 },
        { time: 0.2, strength: 0.2 },
        { time: 0.205, strength: 0.2 },
      ]).map((hit) => [hit.time, hit.strength]),
    ).toEqual([
      [0, 0.2],
      [0.1, 0.2],
      [0.2, expect.closeTo(0.3, 12)],
    ]);
    expect(
      impactPlan([
        { time: 0, strength: 0.5 },
        { time: 0.012, strength: 0.5 },
      ]),
    ).toHaveLength(2);
  });

  it('keeps at most the hardest touch-downs', () => {
    const hits = Array.from({ length: 40 }, (_, i) => ({
      time: i * 0.02,
      strength: (i % 10) / 10,
    }));
    const plan = impactPlan(hits);
    expect(plan).toHaveLength(MAX_SOUNDED_IMPACTS);
    expect(Math.min(...plan.map((hit) => hit.strength))).toBeGreaterThan(0.2);
  });

  it('buzzes on the hard touch-downs, from the first one, at most four times', () => {
    expect(
      impactVibration([
        { time: 0.3, strength: 1 },
        { time: 0.32, strength: 1 },
        { time: 0.5, strength: 0.6 },
        { time: 0.6, strength: 0.1 },
      ]),
    ).toEqual({ delay: 300, pattern: [22, 178, 12] });
    expect(impactVibration([{ time: 0.3, strength: 0.1 }])).toEqual({
      delay: 0,
      pattern: [],
    });
    const many = Array.from({ length: 10 }, (_, i) => ({
      time: i * 0.1,
      strength: 1,
    }));
    expect(impactVibration(many).pattern).toHaveLength(7);
  });

  it('buzzes from a quarter of full strength, in time order, 60 ms apart at the least', () => {
    expect(
      impactVibration([
        { time: 0.16, strength: 0.25 },
        { time: 0.1, strength: 0.3 },
        { time: 0.05, strength: 0.2499 },
      ]),
    ).toEqual({ delay: 100, pattern: [22, 38, 12] });
  });
});

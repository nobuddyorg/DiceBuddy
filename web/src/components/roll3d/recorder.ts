// A roll clip: the 3D throw's frames copied onto a canvas of the clip's own, then the end card, recorded with
// MediaRecorder from that canvas's stream. Everything stays on the device; the caller saves or shares the blob.

import { captureSound, type SoundCapture } from '@/feedback/sound';

import {
  chooseClipFormat,
  CLIP_BITS_PER_SECOND,
  CLIP_LIMIT_SECONDS,
  CLIP_WAIT_SECONDS,
  clipExtension,
  clipFileName,
  clipSize,
  clipType,
  endCardDone,
  endCardOpacity,
} from './clip';
import { endCardLayout, type EndCardLine, type EndCardRole } from './endCard';

export interface Clip {
  readonly blob: Blob;
  readonly name: string;
}

/** A recording under way: the throw feeds it frames, then says it is over; or it is dropped. */
export interface ClipRecording {
  /** A frame of the throw has been drawn into `source`. */
  frame(source: HTMLCanvasElement): void;
  /** The throw is over: the end card follows, then the clip is made. */
  finish(): void;
  /** Stops without a clip: `onFail` hears of it. */
  cancel(): void;
}

/** Whether this browser can record a clip: a canvas stream, MediaRecorder and a video format it records. */
export function clipsSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.MediaRecorder?.isTypeSupported === 'function' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function' &&
    chooseClipFormat((type) => MediaRecorder.isTypeSupported(type), false) !==
      undefined
  );
}

function cssColour(name: string, fallback: string): string {
  return (
    getComputedStyle(document.documentElement).getPropertyValue(name).trim() ||
    fallback
  );
}

/** The theme's colours, as the page has them now: the clip is in the look the roll was made in. */
function themeColours(): Record<EndCardRole | 'background', string> {
  const foreground = cssColour('--foreground', '#18181b');
  const muted = cssColour('--muted-foreground', '#52525b');
  return {
    background: cssColour('--background', '#fafafa'),
    eyebrow: muted,
    headline: foreground,
    title: foreground,
    body: muted,
    accent: cssColour('--accent', '#4f46e5'),
    brand: muted,
  };
}

/**
 * Starts recording a clip of the throw about to be shown, ending on a card with `lines`. With `sound`, the clatter is
 * recorded too where the browser can. Undefined where nothing can be recorded; `onDone` gets the clip, `onFail` is
 * called when the recording broke off.
 */
export function startClip(options: {
  lines: readonly EndCardLine[];
  time: number;
  sound: boolean;
  onDone(clip: Clip): void;
  onFail(): void;
}): ClipRecording | undefined {
  if (!clipsSupported()) return undefined;
  const capture: SoundCapture | undefined = options.sound
    ? captureSound()
    : undefined;
  const format = chooseClipFormat(
    (type) => MediaRecorder.isTypeSupported(type),
    capture !== undefined,
  )!;
  if (!format.audio) capture?.stop();

  // The throw fills the window; the clip has its shape at a sharable size.
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const size = clipSize(window.innerWidth * scale, window.innerHeight * scale);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (!context) {
    capture?.stop();
    return undefined;
  }
  const colours = themeColours();
  const family = getComputedStyle(document.body).fontFamily || 'sans-serif';
  const font = (weight: number, px: number) => `${weight} ${px}px ${family}`;
  const backdrop = () => {
    context.globalAlpha = 1;
    context.fillStyle = colours.background;
    context.fillRect(0, 0, size.width, size.height);
  };
  backdrop();

  let recorder: MediaRecorder;
  const stream = canvas.captureStream();
  if (format.audio)
    for (const track of capture!.stream.getAudioTracks())
      stream.addTrack(track);
  try {
    recorder = new MediaRecorder(stream, {
      mimeType: format.mimeType,
      videoBitsPerSecond: CLIP_BITS_PER_SECOND,
    });
  } catch {
    capture?.stop();
    return undefined;
  }

  const chunks: Blob[] = [];
  let state: 'waiting' | 'throw' | 'card' | 'stopped' = 'waiting';
  let failed = false;
  let cardTimer: ReturnType<typeof setInterval> | undefined;
  // Should the throw never report its end, the clip ends all the same; should it never start, there is no clip.
  let limit = setTimeout(() => finish(), CLIP_WAIT_SECONDS * 1000);

  const release = () => {
    clearTimeout(limit);
    clearInterval(cardTimer);
    capture?.stop();
    for (const track of stream.getTracks()) track.stop();
  };
  /** Ends the recording; a clip comes of it unless it failed. */
  const stop = () => {
    if (state === 'stopped') return;
    state = 'stopped';
    clearInterval(cardTimer);
    if (recorder.state !== 'inactive') recorder.stop();
    else release();
  };
  /** Ends the recording without a clip, and says so once. */
  const fail = () => {
    if (failed) return;
    failed = true;
    stop();
    options.onFail();
  };

  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  recorder.onstop = () => {
    release();
    if (failed) return;
    const type = clipType(recorder.mimeType, format.mimeType);
    const blob = new Blob(chunks, { type });
    if (blob.size === 0) return fail();
    options.onDone({
      blob,
      name: clipFileName(options.time, clipExtension(type)),
    });
  };
  recorder.onerror = fail;

  // The last frame of the throw, under the end card as it fades in.
  const still = document.createElement('canvas');
  still.width = size.width;
  still.height = size.height;

  function finish() {
    // No frame of the throw ever came (it was skipped before it began, or never drawn): nothing worth a clip.
    if (state === 'waiting') return fail();
    if (state !== 'throw') return;
    state = 'card';
    still.getContext('2d')?.drawImage(canvas, 0, 0);
    const placed = endCardLayout(
      options.lines,
      size.width,
      size.height,
      (text, px, weight) => {
        context!.font = font(weight, px);
        return context!.measureText(text).width;
      },
    );
    const began = performance.now();
    // A timer, not animation frames: in a background tab it still runs (slowly), so the recording still ends.
    const paint = () => {
      const elapsed = (performance.now() - began) / 1000;
      const opacity = endCardOpacity(elapsed);
      backdrop();
      context!.drawImage(still, 0, 0);
      context!.globalAlpha = opacity * 0.94;
      context!.fillStyle = colours.background;
      context!.fillRect(0, 0, size.width, size.height);
      context!.globalAlpha = opacity;
      context!.textAlign = 'center';
      context!.textBaseline = 'middle';
      for (const line of placed) {
        context!.font = font(line.weight, line.size);
        context!.fillStyle = colours[line.role];
        context!.fillText(line.text, line.x, line.y);
      }
      context!.globalAlpha = 1;
      if (endCardDone(elapsed)) stop();
    };
    paint();
    cardTimer = setInterval(paint, 1000 / 30);
  }

  return {
    frame(source) {
      if (state === 'waiting') {
        // From the first frame on screen: the shaders compiling before it are not part of the clip.
        state = 'throw';
        // In slices, so a long clip is not held in one piece until the end.
        recorder.start(250);
        clearTimeout(limit);
        limit = setTimeout(() => finish(), CLIP_LIMIT_SECONDS * 1000);
      }
      if (state !== 'throw') return;
      backdrop();
      context.drawImage(source, 0, 0, size.width, size.height);
    },
    finish,
    cancel: fail,
  };
}

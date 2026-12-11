// Roll clips, the pure parts: which video format this browser records, how big, how long the end card stays and what
// the file is called. The recording itself (recorder.ts) only follows what is decided here.

export interface ClipFormat {
  /** What MediaRecorder is asked for. */
  readonly mimeType: string;
  /** Whether the format carries the clatter as well. */
  readonly audio: boolean;
}

/**
 * The formats tried, the most shareable first: MP4 (H.264) plays on every phone and in every messenger, where the
 * browser records it (Safari, newer Chrome); WebM (VP9, then VP8) is what the others record. Plain types last, for a
 * browser that records the container but does not answer for named codecs.
 */
export const VIDEO_TYPES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/mp4',
  'video/webm',
] as const;

/** The same, with a sound track: AAC goes with MP4, Opus with WebM. */
export const VIDEO_AUDIO_TYPES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
] as const;

/**
 * The first format the browser says it records (`MediaRecorder.isTypeSupported`); with `audio`, one with a sound track
 * if there is one, else a silent one. Undefined where it records none of them.
 */
export function chooseClipFormat(
  isSupported: (type: string) => boolean,
  audio: boolean,
): ClipFormat | undefined {
  if (audio) {
    const mimeType = VIDEO_AUDIO_TYPES.find(isSupported);
    if (mimeType) return { mimeType, audio: true };
  }
  const mimeType = VIDEO_TYPES.find(isSupported);
  return mimeType ? { mimeType, audio: false } : undefined;
}

/** The file extension for a recorded blob's type: what the browser actually made, whatever was asked for. */
export function clipExtension(type: string): 'mp4' | 'webm' {
  return type.split(';')[0].trim().toLowerCase().endsWith('/mp4')
    ? 'mp4'
    : 'webm';
}

/** The type a clip's file is saved with: the recorder's, without codecs, or the asked-for one when it reports none. */
export function clipType(recorded: string, asked: string): string {
  const type = (recorded.trim() || asked).split(';')[0].trim().toLowerCase();
  return type.startsWith('video/') ? type : `video/${clipExtension(type)}`;
}

/** The longest side of a clip, in pixels: sharp on a phone, small enough to share. */
export const CLIP_MAX_SIDE = 720;

/**
 * The clip's size for a canvas of `width` × `height`: the same shape, its longer side at most `maxSide`, and both sides
 * even, which H.264 requires.
 */
export function clipSize(
  width: number,
  height: number,
  maxSide = CLIP_MAX_SIDE,
): { width: number; height: number } {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const even = (side: number) =>
    Math.max(2, 2 * Math.round((side * scale) / 2));
  return { width: even(w), height: even(h) };
}

/** How long the end card stays, in seconds, and how long it takes to fade in. */
export const END_CARD_SECONDS = 1.5;
export const END_CARD_FADE = 0.3;

/** The longest a recording may run, in seconds: should the throw never report its end, the clip still does. */
export const CLIP_LIMIT_SECONDS = 8;
/** How long an armed recording waits for the throw's first frame (three.js loading, shaders compiling) at most. */
export const CLIP_WAIT_SECONDS = 30;

/** The bit rate asked for: plenty for 720 px of dice, a clip of a few hundred kilobytes. */
export const CLIP_BITS_PER_SECOND = 2_500_000;

/** How opaque the end card is `elapsed` seconds after it began: it fades in, then stays. */
export function endCardOpacity(elapsed: number): number {
  return Math.min(1, Math.max(0, elapsed / END_CARD_FADE));
}

/** Whether the end card has been shown long enough for the recording to stop. */
export function endCardDone(elapsed: number): boolean {
  return elapsed >= END_CARD_SECONDS;
}

/** The clip's file name, from when it was rolled (UTC): dicebuddy-roll-2026-12-11-15-30-05.webm. */
export function clipFileName(time: number, extension: string): string {
  const when = new Date(time).toISOString().slice(0, 19).replace(/[T:]/g, '-');
  return `dicebuddy-roll-${when}.${extension}`;
}

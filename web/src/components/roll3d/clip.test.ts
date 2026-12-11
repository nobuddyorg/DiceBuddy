import { describe, expect, it } from 'vitest';

import {
  chooseClipFormat,
  CLIP_MAX_SIDE,
  clipExtension,
  clipFileName,
  clipSize,
  clipType,
  END_CARD_FADE,
  END_CARD_SECONDS,
  endCardDone,
  endCardOpacity,
  VIDEO_AUDIO_TYPES,
  VIDEO_TYPES,
} from './clip';

/** A browser that records exactly these types. */
const records =
  (...types: string[]) =>
  (type: string) =>
    types.includes(type);

describe('the clip format', () => {
  it('prefers MP4, which every phone plays, then WebM VP9, then VP8', () => {
    expect(chooseClipFormat(records(...VIDEO_TYPES), false)).toEqual({
      mimeType: 'video/mp4;codecs=avc1.42E01E',
      audio: false,
    });
    expect(
      chooseClipFormat(
        records('video/webm', 'video/webm;codecs=vp8', 'video/webm;codecs=vp9'),
        false,
      ),
    ).toEqual({ mimeType: 'video/webm;codecs=vp9', audio: false });
    expect(
      chooseClipFormat(records('video/webm', 'video/webm;codecs=vp8'), false),
    ).toEqual({ mimeType: 'video/webm;codecs=vp8', audio: false });
  });

  it('falls back to a plain container when the browser answers for no codec', () => {
    expect(chooseClipFormat(records('video/mp4'), false)?.mimeType).toBe(
      'video/mp4',
    );
    expect(chooseClipFormat(records('video/webm'), false)?.mimeType).toBe(
      'video/webm',
    );
  });

  it('takes a format with a sound track when sound is wanted and recordable', () => {
    expect(
      chooseClipFormat(records(...VIDEO_TYPES, ...VIDEO_AUDIO_TYPES), true),
    ).toEqual({
      mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      audio: true,
    });
    expect(
      chooseClipFormat(
        records('video/webm;codecs=vp9', 'video/webm;codecs=vp8,opus'),
        true,
      ),
    ).toEqual({ mimeType: 'video/webm;codecs=vp8,opus', audio: true });
  });

  it('records silently when no format with sound is there, and never adds sound unasked', () => {
    expect(chooseClipFormat(records('video/webm;codecs=vp9'), true)).toEqual({
      mimeType: 'video/webm;codecs=vp9',
      audio: false,
    });
    expect(
      chooseClipFormat(
        records('video/webm;codecs=vp9,opus', 'video/webm;codecs=vp9'),
        false,
      ),
    ).toEqual({ mimeType: 'video/webm;codecs=vp9', audio: false });
  });

  it('is undefined where the browser records no video at all', () => {
    expect(chooseClipFormat(records('audio/webm'), false)).toBeUndefined();
    expect(chooseClipFormat(records(), true)).toBeUndefined();
  });

  it('lists only video types', () => {
    for (const type of [...VIDEO_TYPES, ...VIDEO_AUDIO_TYPES])
      expect(type.startsWith('video/')).toBe(true);
  });
});

describe('the clip file', () => {
  it('is named after what the browser made', () => {
    expect(clipExtension('video/mp4;codecs=avc1')).toBe('mp4');
    expect(clipExtension(' VIDEO/MP4')).toBe('mp4');
    expect(clipExtension('video/webm;codecs=vp9')).toBe('webm');
    expect(clipExtension('video/x-matroska')).toBe('webm');
    expect(clipExtension('video/mp4 ;codecs=avc1')).toBe('mp4');
  });

  it('is typed without codecs, by the recorder when it says', () => {
    expect(clipType('video/webm;codecs=vp9,opus', 'video/mp4')).toBe(
      'video/webm',
    );
    expect(clipType(' Video/MP4; codecs=avc1 ', 'video/webm')).toBe(
      'video/mp4',
    );
    expect(clipType('', 'video/webm;codecs=vp8')).toBe('video/webm');
    expect(clipType('  ', 'video/mp4')).toBe('video/mp4');
    expect(clipType('Video/X-Matroska ;codecs=avc1', 'video/webm')).toBe(
      'video/x-matroska',
    );
  });

  it('is always a video type, even when the recorder reports something else', () => {
    expect(clipType('application/octet-stream', 'video/webm')).toBe(
      'video/webm',
    );
    expect(clipType('audio/mp4', 'video/webm')).toBe('video/mp4');
  });

  it('carries the time it was rolled, in UTC', () => {
    expect(clipFileName(Date.UTC(2026, 11, 11, 15, 30, 5, 900), 'webm')).toBe(
      'dicebuddy-roll-2026-12-11-15-30-05.webm',
    );
    expect(clipFileName(0, 'mp4')).toBe(
      'dicebuddy-roll-1970-01-01-00-00-00.mp4',
    );
  });
});

describe('the clip size', () => {
  it('keeps a small canvas as it is, in even pixels', () => {
    expect(clipSize(400, 300)).toEqual({ width: 400, height: 300 });
    expect(clipSize(401, 301)).toEqual({ width: 402, height: 302 });
    expect(clipSize(399, 299)).toEqual({ width: 400, height: 300 });
  });

  it('scales a large one down to the longest side, keeping its shape', () => {
    expect(clipSize(1440, 2560)).toEqual({ width: 406, height: CLIP_MAX_SIDE });
    expect(clipSize(2560, 1440)).toEqual({ width: CLIP_MAX_SIDE, height: 406 });
    expect(clipSize(1000, 1000, 500)).toEqual({ width: 500, height: 500 });
    expect(clipSize(CLIP_MAX_SIDE, 100)).toEqual({
      width: CLIP_MAX_SIDE,
      height: 100,
    });
  });

  it('never makes a side smaller than two pixels, whatever it is given', () => {
    expect(clipSize(0, 0)).toEqual({ width: 2, height: 2 });
    expect(clipSize(-5, 10)).toEqual({ width: 2, height: 10 });
    expect(clipSize(10, 0.5)).toEqual({ width: 10, height: 2 });
    expect(clipSize(10_000, 1)).toEqual({ width: CLIP_MAX_SIDE, height: 2 });
  });
});

describe('the end card timing', () => {
  it('fades in, then stays fully opaque', () => {
    expect(endCardOpacity(-1)).toBe(0);
    expect(endCardOpacity(0)).toBe(0);
    expect(endCardOpacity(END_CARD_FADE / 2)).toBeCloseTo(0.5, 12);
    expect(endCardOpacity(END_CARD_FADE)).toBe(1);
    expect(endCardOpacity(END_CARD_SECONDS)).toBe(1);
  });

  it('lasts about one and a half seconds', () => {
    expect(END_CARD_SECONDS).toBe(1.5);
    expect(endCardDone(0)).toBe(false);
    expect(endCardDone(END_CARD_SECONDS - 0.01)).toBe(false);
    expect(endCardDone(END_CARD_SECONDS)).toBe(true);
    expect(endCardDone(END_CARD_SECONDS + 1)).toBe(true);
  });
});

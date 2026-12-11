'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Card } from '@/components/ui/Card';
import { primaryButton, secondaryButton } from '@/components/ui/classes';
import { useI18n } from '@/i18n/useI18n';
import { downloadBlob } from '@/lib/download';
import { useClientValue } from '@/lib/useClientValue';
import { useReducedMotion } from '@/lib/useMotion';
import { useAppState } from '@/state/AppState';
import type { RollRecord } from '@/storage/schema';

import { endCardCaptions, endCardLines } from './endCard';
import {
  clipsSupported,
  startClip,
  type Clip,
  type ClipRecording,
} from './recorder';
import { diceContext } from './support';

type ClipState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'armed' }
  | { readonly kind: 'recording' }
  | {
      readonly kind: 'ready';
      readonly clip: Clip;
      readonly url: string;
      /** The end card as captions (WebVTT), for the preview. */
      readonly captions: string;
    }
  | { readonly kind: 'failed' };

/**
 * Roll clips: "Record the next roll" arms the recorder, and the next throw of the 3D dice is recorded with an end card
 * of its result and odds. Armed ahead rather than recording all the time: the dice are drawn only while they fly, so a
 * clip of the throw just made needs the recorder running from its first frame, and nothing is recorded unasked.
 * `begin(record)` is called as a roll is thrown and gives the recording for the throw, when one is armed.
 */
export function useRollClip() {
  const { t, locale } = useI18n();
  const app = useAppState();
  const on = app.ready && app.settings.features.rollClips;
  const [state, setState] = useState<ClipState>({ kind: 'idle' });
  const stateRef = useRef(state);
  const soundRef = useRef(app.settings.sound);
  useEffect(() => {
    stateRef.current = state;
    soundRef.current = app.settings.sound;
  });

  // The preview's object URL lives as long as the clip it shows.
  useEffect(() => {
    if (state.kind !== 'ready') return;
    return () => {
      URL.revokeObjectURL(state.url);
      URL.revokeObjectURL(state.captions);
    };
  }, [state]);

  const begin = useCallback(
    (record: RollRecord): ClipRecording | undefined => {
      if (!on || stateRef.current.kind !== 'armed') return undefined;
      // A hidden roll's card says only that it was hidden: its dice land showing '?', and its result is never recorded.
      const lines = endCardLines(record, t, locale);
      const recording = startClip({
        lines,
        time: record.time,
        sound: soundRef.current,
        onDone: (clip) =>
          setState({
            kind: 'ready',
            clip,
            url: URL.createObjectURL(clip.blob),
            captions: URL.createObjectURL(
              new Blob([endCardCaptions(lines)], { type: 'text/vtt' }),
            ),
          }),
        onFail: () => setState({ kind: 'failed' }),
      });
      setState(recording ? { kind: 'recording' } : { kind: 'failed' });
      return recording;
    },
    [on, t, locale],
  );

  const panel = on ? <RollClipPanel state={state} setState={setState} /> : null;
  return { begin, panel };
}

function RollClipPanel({
  state,
  setState,
}: {
  state: ClipState;
  setState: (state: ClipState) => void;
}) {
  const { t, language } = useI18n();
  const app = useAppState();
  const reducedMotion = useReducedMotion();
  const supported = useClientValue(clipsSupported, true);
  const webgl = useClientValue(() => diceContext() !== null, true);
  const [status, setStatus] = useState('');
  const throws = app.settings.dice3d && webgl && !reducedMotion;

  const clip = state.kind === 'ready' ? state.clip : undefined;
  const file = useMemo(
    () => clip && new File([clip.blob], clip.name, { type: clip.blob.type }),
    [clip],
  );
  const canShare = useMemo(() => {
    if (!file || typeof navigator === 'undefined') return false;
    try {
      return navigator.canShare?.({ files: [file] }) ?? false;
    } catch {
      return false;
    }
  }, [file]);

  const arm = () => {
    setStatus('');
    setState({ kind: 'armed' });
  };
  const share = async () => {
    if (!file) return;
    try {
      await navigator.share({ files: [file], title: 'DiceBuddy' });
      setStatus(t('clips.shared'));
    } catch {
      // Cancelled, or the share sheet refused it: the clip is still here to save.
    }
  };
  const save = () => {
    if (!clip) return;
    downloadBlob(clip.name, clip.blob);
    setStatus(t('clips.saved'));
  };

  let body: React.ReactNode;
  if (!supported)
    body = (
      <p
        className="text-sm text-muted-foreground"
        data-testid="clip-unsupported"
      >
        {t('clips.unsupported')}
      </p>
    );
  else if (!throws && state.kind !== 'ready')
    body = (
      <p className="text-sm text-muted-foreground" data-testid="clip-no3d">
        {t(reducedMotion ? 'clips.reduced' : 'clips.no3d')}
      </p>
    );
  else if (state.kind === 'armed')
    body = (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm" data-testid="clip-armed">
          <span
            aria-hidden="true"
            className="mr-2 inline-block h-2.5 w-2.5 rounded-full bg-danger align-middle"
          />
          {t('clips.armed')}
        </p>
        <button
          type="button"
          className={secondaryButton}
          onClick={() => setState({ kind: 'idle' })}
          data-testid="clip-cancel"
        >
          {t('clips.cancel')}
        </button>
      </div>
    );
  else if (state.kind === 'recording')
    body = (
      <p className="text-sm text-muted-foreground" data-testid="clip-recording">
        {t('clips.recordingHelp')}
      </p>
    );
  else if (state.kind === 'ready')
    body = (
      <div className="space-y-3">
        <video
          src={state.url}
          controls
          playsInline
          preload="metadata"
          aria-label={t('clips.preview')}
          className="max-h-80 w-full rounded-lg border border-border bg-background"
          data-testid="clip-preview"
          data-type={state.clip.blob.type}
          data-size={state.clip.blob.size}
        >
          <track
            kind="captions"
            src={state.captions}
            srcLang={language}
            label={t('clips.captions')}
            default
          />
        </video>
        <div className="flex flex-wrap gap-2">
          {canShare && (
            <button
              type="button"
              className={primaryButton}
              onClick={() => void share()}
              data-testid="clip-share"
            >
              {t('clips.share')}
            </button>
          )}
          <button
            type="button"
            className={canShare ? secondaryButton : primaryButton}
            onClick={save}
            data-testid="clip-save"
          >
            {t('clips.save')}
          </button>
          <button
            type="button"
            className={secondaryButton}
            onClick={arm}
            data-testid="clip-again"
          >
            {t('clips.again')}
          </button>
          <button
            type="button"
            className={secondaryButton}
            onClick={() => {
              setStatus('');
              setState({ kind: 'idle' });
            }}
            data-testid="clip-discard"
          >
            {t('clips.discard')}
          </button>
        </div>
      </div>
    );
  else
    body = (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">
          {state.kind === 'failed' ? t('clips.failed') : t('clips.help')}
        </p>
        <button
          type="button"
          className={secondaryButton}
          onClick={arm}
          data-testid="clip-arm"
        >
          {t('clips.arm')}
        </button>
      </div>
    );

  return (
    <Card title={t('clips.title')} testId="clip-card">
      {body}
      {/* What happened, for everyone and for screen readers: recording, the clip ready, shared or saved. */}
      <p
        role="status"
        className="mt-2 text-sm empty:hidden"
        data-testid="clip-status"
      >
        {status ||
          (state.kind === 'recording'
            ? t('clips.recording')
            : state.kind === 'ready'
              ? t('clips.ready')
              : '')}
      </p>
    </Card>
  );
}

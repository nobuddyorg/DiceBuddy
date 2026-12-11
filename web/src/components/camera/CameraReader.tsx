'use client';

import { useEffect, useRef, useState } from 'react';

import { detectDice, type DetectedDie } from '@/camera/detect';
import { nextValue } from '@/camera/roll';
import { useI18n } from '@/i18n/useI18n';

import { primaryButton, secondaryButton } from '../ui/classes';

/** Frames are read at most this many pixels on their longer side: pips stay a few pixels wide, and reading stays quick. */
const MAX_SIDE = 480;
/** Below this the reading is shown as one to check. */
const UNSURE = 0.6;

type Problem =
  'denied' | 'noCamera' | 'busy' | 'unsupported' | 'insecure' | 'failed';

/** What a getUserMedia rejection means for someone holding the phone (MDN, MediaDevices.getUserMedia, Exceptions). */
function problemOf(error: unknown): Problem {
  switch ((error as { name?: string }).name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'denied';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'noCamera';
    case 'NotReadableError':
      return 'busy';
    default:
      return 'failed';
  }
}

interface Reading {
  readonly width: number;
  readonly height: number;
  readonly dice: readonly DetectedDie[];
  readonly values: readonly (number | undefined)[];
}

/**
 * Reads pip d6 dice through the rear camera, on the device: a frame is drawn to a canvas and read by the detector
 * (camera/detect.ts). What it found is drawn over the frame for a one-tap check – a tap on a die changes its value –
 * then `onSave` gets the values, left to right. Nothing of the picture is kept, and the camera is let go when the
 * reader closes, the page is hidden or one leaves it.
 */
export function CameraReader({
  saveLabel,
  onSave,
}: {
  saveLabel: string;
  onSave: (values: number[]) => void;
}) {
  const { t } = useI18n();
  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLCanvasElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [phase, setPhase] = useState<'idle' | 'starting' | 'live' | 'review'>(
    'idle',
  );
  const [problem, setProblem] = useState<Problem>();
  const [reading, setReading] = useState<Reading>();

  const stop = () => {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  };

  // Let the camera go when the reader goes, and when the page is hidden (another app, a locked phone).
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState !== 'hidden' || !stream.current) return;
      stop();
      setPhase('idle');
      setReading(undefined);
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      stop();
    };
  }, []);

  const start = async () => {
    setProblem(undefined);
    setReading(undefined);
    if (!window.isSecureContext) return setProblem('insecure');
    if (!navigator.mediaDevices?.getUserMedia) return setProblem('unsupported');
    setPhase('starting');
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      stream.current = media;
      setPhase('live');
    } catch (error) {
      setProblem(problemOf(error));
      setPhase('idle');
    }
  };

  // The stream goes to the video once it is on the page.
  useEffect(() => {
    if (phase !== 'live' || !video.current || !stream.current) return;
    video.current.srcObject = stream.current;
    void video.current.play().catch(() => undefined);
  }, [phase]);

  const read = () => {
    const source = video.current;
    const canvas = frame.current;
    if (!source || !canvas || source.videoWidth === 0) return;
    const scale = Math.min(
      1,
      MAX_SIDE / Math.max(source.videoWidth, source.videoHeight),
    );
    const width = Math.round(source.videoWidth * scale);
    const height = Math.round(source.videoHeight * scale);
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return;
    context.drawImage(source, 0, 0, width, height);
    const dice = detectDice(context.getImageData(0, 0, width, height));
    setReading({
      width,
      height,
      dice,
      values: dice.map((die) => die.value),
    });
    setPhase('review');
  };

  const close = () => {
    stop();
    setPhase('idle');
    setReading(undefined);
  };

  const values = reading?.values ?? [];
  const complete =
    values.length > 0 && values.every((value) => value !== undefined);

  return (
    <div className="space-y-3" data-testid="camera-reader">
      <p className="text-sm text-muted-foreground">{t('camera.intro')}</p>
      {problem && (
        <p
          role="alert"
          className="rounded-lg border border-danger px-3 py-2 text-sm text-danger"
          data-testid="camera-problem"
        >
          {t(`camera.problem.${problem}`)}
        </p>
      )}
      {(phase === 'live' || phase === 'review') && (
        <div className="relative overflow-hidden rounded-lg bg-black">
          <video
            ref={video}
            className={phase === 'live' ? 'block w-full' : 'hidden'}
            muted
            playsInline
            // The picture is for the eye; the instructions and the read dice below say the same in words.
            aria-hidden="true"
            data-testid="camera-video"
          />
          <canvas
            ref={frame}
            className={phase === 'review' ? 'block w-full' : 'hidden'}
            aria-hidden="true"
            data-testid="camera-frame"
          />
          {phase === 'review' &&
            reading?.dice.map((die, index) => {
              const value = values[index];
              const unsure = die.confidence < UNSURE || value === undefined;
              return (
                <button
                  key={index}
                  type="button"
                  className={`absolute flex items-center justify-center rounded-md border-2 bg-black/30 text-lg font-bold text-white ${unsure ? 'border-dashed border-amber-300' : 'border-emerald-300'}`}
                  style={{
                    left: `${(die.box.x / reading.width) * 100}%`,
                    top: `${(die.box.y / reading.height) * 100}%`,
                    width: `${(die.box.width / reading.width) * 100}%`,
                    height: `${(die.box.height / reading.height) * 100}%`,
                  }}
                  aria-label={
                    value === undefined
                      ? t('camera.dieUnknown', { number: index + 1 })
                      : t('camera.die', { number: index + 1, value })
                  }
                  onClick={() =>
                    setReading({
                      ...reading,
                      values: values.map((v, i) =>
                        i === index ? nextValue(v) : v,
                      ),
                    })
                  }
                  data-testid="camera-die"
                >
                  {value ?? '?'}
                </button>
              );
            })}
        </div>
      )}
      {phase === 'review' && reading && (
        <p aria-live="polite" className="text-sm" data-testid="camera-result">
          {reading.dice.length === 0
            ? t('camera.none')
            : t('camera.found', {
                values: values.map((value) => value ?? '?').join(', '),
              })}
          {reading.dice.some((die) => die.confidence < UNSURE) &&
            ` ${t('camera.unsure')}`}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {phase === 'idle' || phase === 'starting' ? (
          <button
            type="button"
            className={primaryButton}
            onClick={() => void start()}
            disabled={phase === 'starting'}
            data-testid="camera-start"
          >
            {t('camera.start')}
          </button>
        ) : phase === 'live' ? (
          <button
            type="button"
            className={primaryButton}
            onClick={read}
            data-testid="camera-read"
          >
            {t('camera.read')}
          </button>
        ) : (
          <>
            <button
              type="button"
              className={primaryButton}
              disabled={!complete}
              onClick={() => {
                onSave(values as number[]);
                setReading(undefined);
                setPhase('live');
              }}
              data-testid="camera-save"
            >
              {saveLabel}
            </button>
            <button
              type="button"
              className={secondaryButton}
              onClick={() => {
                setReading(undefined);
                setPhase('live');
              }}
              data-testid="camera-retry"
            >
              {t('camera.retry')}
            </button>
          </>
        )}
        {(phase === 'live' || phase === 'review') && (
          <button
            type="button"
            className={secondaryButton}
            onClick={close}
            data-testid="camera-stop"
          >
            {t('camera.stop')}
          </button>
        )}
      </div>
    </div>
  );
}

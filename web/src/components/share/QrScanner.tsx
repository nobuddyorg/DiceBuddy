'use client';

import jsQR from 'jsqr';
import { useEffect, useRef, useState } from 'react';

import { useI18n } from '@/i18n/useI18n';

import { secondaryButton } from '../ui/classes';

interface DetectorLike {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}

/** The browser's own QR detector where it has one; jsQR on canvas frames otherwise. */
function makeDetector(): DetectorLike | undefined {
  const Detector = (
    globalThis as unknown as {
      BarcodeDetector?: new (options: { formats: string[] }) => DetectorLike;
    }
  ).BarcodeDetector;
  return Detector ? new Detector({ formats: ['qr_code'] }) : undefined;
}

/** Scans a QR code with the camera and reports its text once. */
export function QrScanner({ onCode }: { onCode: (text: string) => void }) {
  const { t } = useI18n();
  const video = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState(false);
  const [problem, setProblem] = useState('');
  const callback = useRef(onCode);
  useEffect(() => {
    callback.current = onCode;
  });

  useEffect(() => {
    if (!active) return;
    let stream: MediaStream | undefined;
    let stopped = false;
    let timer = 0;
    const canvas = document.createElement('canvas');
    const detector = makeDetector();
    const scan = async () => {
      const element = video.current;
      if (stopped || !element || element.readyState < 2) {
        timer = window.setTimeout(() => void scan(), 200);
        return;
      }
      let found: string | undefined;
      try {
        if (detector) {
          found = (await detector.detect(element))[0]?.rawValue;
        } else {
          canvas.width = element.videoWidth;
          canvas.height = element.videoHeight;
          const context = canvas.getContext('2d', { willReadFrequently: true });
          context?.drawImage(element, 0, 0);
          const image = context?.getImageData(
            0,
            0,
            canvas.width,
            canvas.height,
          );
          found = image
            ? jsQR(image.data, image.width, image.height, {
                inversionAttempts: 'dontInvert',
              })?.data
            : undefined;
        }
      } catch {
        found = undefined;
      }
      if (found && !stopped) {
        setActive(false);
        callback.current(found);
        return;
      }
      timer = window.setTimeout(() => void scan(), 200);
    };
    // No camera API at all on an insecure (http) page or an old browser: the catch says so, the text code still works.
    const camera = navigator.mediaDevices
      ? navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        })
      : Promise.reject(new Error('no camera API'));
    camera
      .then((media) => {
        stream = media;
        if (stopped) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        if (video.current) {
          video.current.srcObject = media;
          void video.current.play();
        }
        void scan();
      })
      .catch(() => {
        setProblem(t('share.cameraProblem'));
        setActive(false);
      });
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [active, t]);

  return (
    <div className="space-y-2">
      {active ? (
        <>
          <video
            ref={video}
            className="w-full max-w-80 rounded-lg bg-black"
            muted
            playsInline
            aria-label={t('share.cameraView')}
          />
          <button
            type="button"
            className={secondaryButton}
            onClick={() => setActive(false)}
          >
            {t('share.stopCamera')}
          </button>
        </>
      ) : (
        <button
          type="button"
          className={secondaryButton}
          onClick={() => {
            setProblem('');
            setActive(true);
          }}
          data-testid="scan-button"
        >
          {t('share.scan')}
        </button>
      )}
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}

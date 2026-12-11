'use client';

import { useEffect, useId, useMemo, useState } from 'react';

import { useI18n } from '@/i18n/useI18n';
import { downscalePhoto } from '@/lib/photo';
import { useAppState } from '@/state/AppState';

import { secondaryButton } from '../ui/classes';

/** An object URL for a blob, revoked when the blob changes or the component goes. */
function useObjectUrl(blob: Blob | undefined): string | undefined {
  const url = useMemo(() => blob && URL.createObjectURL(blob), [blob]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  return url;
}

/** The stored photo of a die or a set, re-read after every write. */
function useStoredPhoto(id: string | undefined) {
  const app = useAppState();
  const { revision } = app;
  const read = app.photo;
  const [photo, setPhoto] = useState<{ id: string; blob: Blob }>();
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void read(id).then((stored) => {
      if (!cancelled) setPhoto(stored && { id, blob: stored.blob });
    });
    return () => {
      cancelled = true;
    };
  }, [id, read, revision]);
  return photo && photo.id === id ? photo.blob : undefined;
}

/** A die's or a set's photo, small and square-cropped; nothing when it has none. */
export function Photo({
  id,
  name,
  size = 'small',
}: {
  id: string;
  name: string;
  size?: 'small' | 'large';
}) {
  const { t } = useI18n();
  const url = useObjectUrl(useStoredPhoto(id));
  if (!url) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a blob from IndexedDB, which next/image cannot load.
    <img
      src={url}
      alt={t('collection.photoOf', { name })}
      className={`${size === 'large' ? 'h-24 w-24' : 'h-14 w-14'} shrink-0 rounded-lg border border-border object-cover`}
      data-testid="collection-photo"
    />
  );
}

/** What an editor does with the photo on save: keep it, store a new one, or remove it. */
export type PhotoChange =
  | { readonly kind: 'keep' }
  | {
      readonly kind: 'new';
      readonly blob: Blob;
      readonly width: number;
      readonly height: number;
    }
  | { readonly kind: 'remove' };

/** Applies an editor's photo change to the die or set `id`. */
export async function applyPhotoChange(
  app: ReturnType<typeof useAppState>,
  id: string,
  change: PhotoChange,
): Promise<void> {
  if (change.kind === 'new')
    await app.savePhoto({
      id,
      blob: change.blob,
      width: change.width,
      height: change.height,
    });
  else if (change.kind === 'remove') await app.deletePhoto(id);
}

/**
 * Take a photo with the camera or choose one, downscaled on the device at once; or remove the one there is. The photo
 * is stored only when the editor saves.
 */
export function PhotoField({
  ownerId,
  name,
  change,
  onChange,
}: {
  ownerId: string | undefined;
  name: string;
  change: PhotoChange;
  onChange: (change: PhotoChange) => void;
}) {
  const { t } = useI18n();
  const takeId = useId();
  const chooseId = useId();
  const stored = useStoredPhoto(ownerId);
  const shown =
    change.kind === 'new'
      ? change.blob
      : change.kind === 'keep'
        ? stored
        : undefined;
  const url = useObjectUrl(shown);
  const [problem, setProblem] = useState(false);
  const [busy, setBusy] = useState(false);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setProblem(false);
    setBusy(true);
    try {
      onChange({ kind: 'new', ...(await downscalePhoto(file)) });
    } catch {
      setProblem(true);
    } finally {
      setBusy(false);
    }
  };
  // A hidden file input and the button-like label that opens it, which shows the input's keyboard focus.
  const button = (
    id: string,
    capture: boolean,
    text: string,
    testId: string,
  ) => (
    <span>
      <input
        id={id}
        type="file"
        accept="image/*"
        // The camera straight away where the device has one; the other button picks from the gallery or files.
        {...(capture ? { capture: 'environment' } : {})}
        className="peer sr-only"
        onChange={(event) => {
          void pick(event.target.files?.[0]);
          event.target.value = '';
        }}
        data-testid={testId}
      />
      <label
        htmlFor={id}
        className={`${secondaryButton} cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent`}
      >
        {text}
      </label>
    </span>
  );

  return (
    <fieldset>
      <legend className="text-sm font-semibold">{t('collection.photo')}</legend>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- a blob made on the device, which next/image cannot load.
          <img
            src={url}
            alt={t('collection.photoOf', { name: name || '…' })}
            className="h-24 w-24 rounded-lg border border-border object-cover"
            data-testid="photo-preview"
            data-width={change.kind === 'new' ? change.width : undefined}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            {t('collection.noPhoto')}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {button(takeId, true, t('collection.takePhoto'), 'photo-take')}
          {button(chooseId, false, t('collection.choosePhoto'), 'photo-choose')}
          {url && (
            <button
              type="button"
              className={secondaryButton}
              onClick={() => onChange({ kind: 'remove' })}
              data-testid="photo-remove"
            >
              {t('collection.removePhoto')}
            </button>
          )}
        </div>
      </div>
      <p role="status" className="mt-1 text-sm empty:hidden">
        {busy
          ? t('collection.photoWorking')
          : problem
            ? t('collection.photoProblem')
            : ''}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        {t('collection.photoPrivacy')}
      </p>
    </fieldset>
  );
}

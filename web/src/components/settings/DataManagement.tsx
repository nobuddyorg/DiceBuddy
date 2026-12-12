'use client';

import { useId, useState } from 'react';

import { useI18n } from '@/i18n/useI18n';
import { download, stamp } from '@/lib/download';
import { useAppState } from '@/state/AppState';
import { toCsv } from '@/storage/csv';
import { ImportError } from '@/storage/migrations';

import { dangerButton, secondaryButton } from '../ui/classes';
import { Dialog } from '../ui/Dialog';
import { Segmented } from '../ui/Segmented';

/** Export (CSV and JSON), import (any schema version) and delete everything. */
export function DataManagement() {
  const { t, tCount } = useI18n();
  const app = useAppState();
  const fileId = useId();
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [status, setStatus] = useState('');
  const [confirming, setConfirming] = useState(false);
  // A replacing import empties the device first: the file waits here until that is confirmed.
  const [replacing, setReplacing] = useState<File>();
  const [images, setImages] = useState(true);
  // Photos of the dice collection make the file much larger, so they go along only when asked.
  const [withPhotos, setWithPhotos] = useState(false);
  const store = app.store;
  if (!store) return null;
  const skinImages = app.customSkins.some((skin) => skin.image);

  const exportJson = async (sessionOnly: boolean) => {
    const data = await store.exportAll(Date.now(), {
      images: images && !sessionOnly,
      photos: withPhotos && !sessionOnly,
    });
    const sessionId = app.session?.id;
    const content =
      sessionOnly && sessionId
        ? {
            ...data,
            sessions: data.sessions.filter((s) => s.id === sessionId),
            rolls: data.rolls.filter((r) => r.sessionId === sessionId),
            players: data.players.filter((p) => p.sessionId === sessionId),
            pools: [],
            skins: [],
            sets: [],
          }
        : data;
    download(
      `dicebuddy-${sessionOnly ? 'session' : 'all'}-${stamp()}.json`,
      'application/json',
      JSON.stringify(content, null, 2),
    );
  };
  const exportCsv = async (sessionOnly: boolean) => {
    const data = await store.exportAll(Date.now());
    download(
      `dicebuddy-${sessionOnly ? 'session' : 'all'}-${stamp()}.csv`,
      'text/csv',
      toCsv(data, sessionOnly ? app.session?.id : undefined),
    );
  };
  const importFile = async (file: File) => {
    try {
      const data = await store.importAll(
        JSON.parse(await file.text()) as unknown,
        mode,
      );
      await app.reload();
      const counts = {
        rolls: data.rolls.length,
        sessions: data.sessions.length,
        skins: data.skins.length,
      };
      setStatus(
        t(counts.skins > 0 ? 'data.importedSkins' : 'data.imported', {
          sessions: tCount('data.sessions', counts.sessions),
          rolls: tCount('data.rolls', counts.rolls),
          skins: tCount('data.skins', counts.skins),
        }),
      );
    } catch (error) {
      setStatus(
        error instanceof ImportError
          ? t(`data.importError.${error.reason}`)
          : t('data.importError.malformed'),
      );
    }
  };

  return (
    <div className="space-y-4" data-testid="data-management">
      <div className="space-y-2">
        <h3 className="font-semibold">{t('data.export')}</h3>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={secondaryButton}
            onClick={() => void exportJson(false)}
            data-testid="export-json"
          >
            {t('data.allJson')}
          </button>
          <button
            type="button"
            className={secondaryButton}
            onClick={() => void exportCsv(false)}
            data-testid="export-csv"
          >
            {t('data.allCsv')}
          </button>
          {app.session && (
            <>
              <button
                type="button"
                className={secondaryButton}
                onClick={() => void exportJson(true)}
              >
                {t('data.sessionJson')}
              </button>
              <button
                type="button"
                className={secondaryButton}
                onClick={() => void exportCsv(true)}
                data-testid="export-session-csv"
              >
                {t('data.sessionCsv')}
              </button>
            </>
          )}
        </div>
        <p className="text-sm text-muted-foreground">{t('data.exportHint')}</p>
        {skinImages && (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-accent"
              checked={images}
              onChange={(event) => setImages(event.target.checked)}
              data-testid="export-skin-images"
            />
            {t('data.includeImages')}
          </label>
        )}
        {/* The collection's photos: off unless asked, as they make the file much larger. */}
        {app.settings.features.diceWorkshop && (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-accent"
              checked={withPhotos}
              onChange={(event) => setWithPhotos(event.target.checked)}
              data-testid="export-photos"
            />
            {t('data.withPhotos')}
          </label>
        )}
      </div>
      <div className="space-y-2">
        <h3 className="font-semibold">{t('data.import')}</h3>
        <Segmented
          label={t('data.importMode')}
          options={[
            { value: 'merge', label: t('data.merge') },
            { value: 'replace', label: t('data.replace') },
          ]}
          value={mode}
          onChange={setMode}
        />
        <label htmlFor={fileId} className={`${secondaryButton} cursor-pointer`}>
          {t('data.chooseFile')}
        </label>
        <input
          id={fileId}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file && mode === 'replace') setReplacing(file);
            else if (file) void importFile(file);
            event.target.value = '';
          }}
          data-testid="import-file"
        />
        <p role="status" className="text-sm" data-testid="data-status">
          {status}
        </p>
      </div>
      <div className="space-y-2">
        <h3 className="font-semibold">{t('data.delete')}</h3>
        <button
          type="button"
          className={dangerButton}
          onClick={() => setConfirming(true)}
          data-testid="delete-all"
        >
          {t('data.deleteAll')}
        </button>
      </div>
      <Dialog
        open={replacing !== undefined}
        onClose={() => setReplacing(undefined)}
        title={t('data.replaceTitle')}
        testId="import-replace-dialog"
      >
        <p>{t('data.replaceConfirm', { file: replacing?.name ?? '' })}</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={dangerButton}
            onClick={() => {
              if (replacing) void importFile(replacing);
              setReplacing(undefined);
            }}
            data-testid="import-replace-confirm"
          >
            {t('data.replace')}
          </button>
          <button
            type="button"
            className={secondaryButton}
            onClick={() => setReplacing(undefined)}
          >
            {t('common.cancel')}
          </button>
        </div>
      </Dialog>
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={t('data.deleteTitle')}
        testId="delete-all-dialog"
      >
        <p>{t('data.deleteConfirm')}</p>
        <div className="flex gap-2">
          <button
            type="button"
            className={dangerButton}
            onClick={() => {
              void store
                .clearAll()
                .then(() => app.reload())
                .then(() => setStatus(t('data.deleted')));
              setConfirming(false);
            }}
            data-testid="delete-all-confirm"
          >
            {t('data.deleteAll')}
          </button>
          <button
            type="button"
            className={secondaryButton}
            onClick={() => setConfirming(false)}
          >
            {t('common.cancel')}
          </button>
        </div>
      </Dialog>
    </div>
  );
}

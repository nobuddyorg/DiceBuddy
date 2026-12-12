'use client';

import Link from 'next/link';
import { useId, useState } from 'react';

import { ReadCode } from '@/components/share/CodeExchange';
import { Card } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import {
  dangerButton,
  quietButton,
  secondaryButton,
} from '@/components/ui/classes';
import { useI18n } from '@/i18n/useI18n';
import {
  copySkin,
  recipeOf,
  type CustomSkin,
  type SkinRecipe,
} from '@/appearance/customSkin';
import { newId } from '@/lib/id';
import {
  imageBytes,
  readSkinCode,
  readSkinFile,
  type SkinRead,
} from '@/appearance/skinCodec';
import { useTheme } from '@/appearance/useTheme';
import {
  WORLD_SKINS,
  type CustomSkinId,
  type WorldSkin,
} from '@/appearance/worldSkins';
import { useAppState } from '@/state/AppState';
import type { SkinRecord } from '@/storage/schema';

import { downscaleImage } from './image';
import { skinName } from './names';
import { SkinEditor } from './SkinEditor';
import { SkinShare } from './SkinShare';

/** A fresh id for a skin made on this device: the prefix and twelve hex digits. */
function newSkinId(): CustomSkinId {
  return `my-${newId().replace(/-/g, '').slice(0, 12)}`;
}

interface Editing {
  readonly skin: CustomSkin;
  readonly image?: Blob;
  readonly createdAt: number;
  readonly isNew: boolean;
}

/**
 * Settings → Appearance → Your skins: start a skin from a world skin (or a copy of one of your own), edit, share and
 * delete the ones you made, and take in a skin a friend shared, as a file or a QR code. Choosing one to wear happens in
 * Settings → Appearance next to the world skins, or with Use here.
 */
export function SkinWorkshop() {
  const { t } = useI18n();
  const app = useAppState();
  const { chosen } = useTheme();
  const [editing, setEditing] = useState<Editing>();
  const [sharing, setSharing] = useState<SkinRecord>();
  const [deleting, setDeleting] = useState<SkinRecord>();
  const [status, setStatus] = useState('');
  const fileId = useId();
  const skins = app.customSkins;
  const active = app.settings.appearance.skin;

  const start = (from: WorldSkin | SkinRecord) => {
    setStatus('');
    setEditing({
      skin: copySkin(
        from,
        newSkinId(),
        t('skinEditor.copyName', { name: skinName(t, from.id) }),
      ),
      image: 'image' in from ? from.image : undefined,
      createdAt: Number.NaN,
      isNew: true,
    });
  };

  const save = (skin: CustomSkin, image: Blob | undefined) => {
    if (!editing) return;
    // A new skin is stamped when it is saved, so the list keeps the order they were made in.
    const createdAt = editing.isNew ? Date.now() : editing.createdAt;
    // Only the recipe's own fields, so an image removed in the editor does not ride along from the stored record.
    const record: SkinRecord = {
      ...recipeOf(skin),
      id: skin.id,
      createdAt,
      ...(image ? { image } : {}),
    };
    void app.saveSkin(record);
    setEditing(undefined);
    setStatus(t('skinEditor.saved', { name: skin.name }));
  };

  const use = (id: CustomSkinId) =>
    app.updateSettings({
      appearance: { ...app.settings.appearance, skin: id },
    });

  /** A skin read from a file or a code, under a new id on this device; its image redrawn here before it is kept. */
  const take = async (read: SkinRead) => {
    if (!read.ok) {
      setStatus(t(`skinEditor.importError.${read.error}`));
      return;
    }
    let image: Blob | undefined;
    if (read.image) {
      const { type, bytes } = imageBytes(read.image);
      try {
        image = await downscaleImage(new Blob([bytes as BlobPart], { type }));
      } catch {
        setStatus(t('skinEditor.importError.image'));
        return;
      }
    }
    const recipe: SkinRecipe = read.recipe;
    const record: SkinRecord = {
      ...recipe,
      id: newSkinId(),
      createdAt: Date.now(),
      ...(image ? { image } : {}),
    };
    await app.saveSkin(record);
    setStatus(t('skinEditor.imported', { name: record.name }));
  };

  if (editing)
    return (
      <SkinEditor
        key={editing.skin.id}
        initial={editing.skin}
        initialImage={editing.image}
        isNew={editing.isNew}
        onSave={save}
        onCancel={() => setEditing(undefined)}
      />
    );

  return (
    <div className="space-y-4">
      <p
        role="status"
        className="text-sm empty:hidden"
        data-testid="skin-status"
      >
        {status}
      </p>

      {skins.length > 0 && (
        <Card title={t('skinEditor.yourSkins')} testId="skin-list">
          <ul className="divide-y divide-border">
            {skins.map((skin) => (
              <li
                key={skin.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0"
                data-testid={`custom-skin-${skin.id}`}
              >
                <span
                  aria-hidden="true"
                  className="skin-swatch h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-border"
                  data-skin={skin.id}
                  data-theme={chosen}
                >
                  <span className="m-2 block h-7 w-7 rounded-md bg-accent" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold break-words">
                    {skin.name}
                  </span>
                  {active === skin.id && (
                    <span className="block text-xs text-muted-foreground">
                      {t('skinEditor.inUse')}
                    </span>
                  )}
                </span>
                <span className="flex flex-wrap gap-1">
                  {active !== skin.id && (
                    <button
                      type="button"
                      className={secondaryButton}
                      onClick={() => use(skin.id)}
                      data-testid="custom-skin-use"
                    >
                      {t('skinEditor.use')}
                    </button>
                  )}
                  <button
                    type="button"
                    className={quietButton}
                    onClick={() =>
                      setEditing({
                        skin: { ...recipeOf(skin), id: skin.id },
                        image: skin.image,
                        createdAt: skin.createdAt,
                        isNew: false,
                      })
                    }
                    aria-label={t('skinEditor.editNamed', { name: skin.name })}
                    data-testid="custom-skin-edit"
                  >
                    {t('skinEditor.edit')}
                  </button>
                  <button
                    type="button"
                    className={quietButton}
                    onClick={() => start(skin)}
                    aria-label={t('skinEditor.copyNamed', { name: skin.name })}
                    data-testid="custom-skin-copy"
                  >
                    {t('skinEditor.copy')}
                  </button>
                  <button
                    type="button"
                    className={quietButton}
                    onClick={() => setSharing(skin)}
                    aria-label={t('skinEditor.shareNamed', { name: skin.name })}
                    data-testid="custom-skin-share"
                  >
                    {t('skinEditor.share')}
                  </button>
                  <button
                    type="button"
                    className={quietButton}
                    onClick={() => setDeleting(skin)}
                    aria-label={t('skinEditor.deleteNamed', {
                      name: skin.name,
                    })}
                    data-testid="custom-skin-delete"
                  >
                    {t('skinEditor.delete')}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title={t('skinEditor.startTitle')} testId="skin-start">
        <p className="mb-3 text-sm text-muted-foreground">
          {t('skinEditor.startHelp')}
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {WORLD_SKINS.map((world) => (
            <button
              key={world.id}
              type="button"
              className="press group block rounded-xl border border-border p-1.5 text-left hover:border-control-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              onClick={() => start(world)}
              data-testid={`skin-start-${world.id}`}
            >
              <span
                aria-hidden="true"
                className="swatch skin-swatch block h-14 overflow-hidden rounded-lg border border-border p-2"
                data-skin={world.id}
                data-theme={chosen}
              >
                <span className="surface flex h-full items-center justify-end rounded-md px-2">
                  <span className="h-3 w-7 rounded-full bg-accent" />
                </span>
              </span>
              <span className="block px-1 pt-1.5 text-sm font-semibold">
                {skinName(t, world.id)}
              </span>
            </button>
          ))}
        </div>
      </Card>

      <Card title={t('skinEditor.importTitle')} testId="skin-import">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {t('skinEditor.importHelp')}
          </p>
          <div>
            <label
              htmlFor={fileId}
              className={`${secondaryButton} cursor-pointer`}
            >
              {t('skinEditor.importFile')}
            </label>
            <input
              id={fileId}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file)
                  void file.text().then((text) => take(readSkinFile(text)));
                event.target.value = '';
              }}
              data-testid="skin-import-file"
            />
          </div>
          <ReadCode
            title={t('skinEditor.importCode')}
            onCode={(code) => void readSkinCode(code).then(take)}
            testId="skin-import-code"
          />
        </div>
      </Card>

      <Link href="/settings/" className={quietButton}>
        {t('skinEditor.back')}
      </Link>

      <SkinShare skin={sharing} onClose={() => setSharing(undefined)} />
      <Dialog
        open={deleting !== undefined}
        onClose={() => setDeleting(undefined)}
        title={t('skinEditor.deleteTitle', { name: deleting?.name ?? '' })}
        testId="skin-delete-dialog"
      >
        <p>{t('skinEditor.deleteConfirm')}</p>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            className={dangerButton}
            onClick={() => {
              if (deleting) void app.deleteSkin(deleting.id);
              setDeleting(undefined);
            }}
            data-testid="skin-delete-confirm"
          >
            {t('skinEditor.delete')}
          </button>
          <button
            type="button"
            className={secondaryButton}
            onClick={() => setDeleting(undefined)}
          >
            {t('common.cancel')}
          </button>
        </div>
      </Dialog>
    </div>
  );
}

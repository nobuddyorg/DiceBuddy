'use client';

import { useEffect, useState } from 'react';

import { ShowCode } from '@/components/share/CodeExchange';
import { Dialog } from '@/components/ui/Dialog';
import { secondaryButton } from '@/components/ui/classes';
import { useI18n } from '@/i18n/useI18n';
import { download } from '@/lib/download';
import {
  encodeSkinCode,
  imageDataUrl,
  MAX_CODE_LENGTH,
  skinFile,
} from '@/appearance/skinCodec';
import type { SkinRecord } from '@/storage/schema';

/** A skin's image as a data URL, for the file that carries it. */
async function imageOf(skin: SkinRecord): Promise<string | undefined> {
  if (!skin.image) return undefined;
  return imageDataUrl(
    skin.image.type,
    new Uint8Array(await skin.image.arrayBuffer()),
  );
}

/** A file name made of the skin's name: letters and digits, the rest dashes. */
function fileName(skin: SkinRecord): string {
  const slug = skin.name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `dicebuddy-skin-${slug || 'mine'}.json`;
}

/**
 * Hands a skin to a friend without a server: as a file (its background image in it, if it has one), or as a QR code
 * to scan from this screen (the colours and choices only: an image would not fit), with the same code as text to copy.
 */
export function SkinShare({
  skin,
  onClose,
}: {
  skin: SkinRecord | undefined;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [code, setCode] = useState<{ id: string; text: string }>();

  useEffect(() => {
    if (!skin) return;
    let cancelled = false;
    void encodeSkinCode(skin).then((text) => {
      if (!cancelled) setCode({ id: skin.id, text });
    });
    return () => {
      cancelled = true;
    };
  }, [skin]);

  const saveFile = async () => {
    if (!skin) return;
    download(
      fileName(skin),
      'application/json',
      skinFile(skin, await imageOf(skin)),
    );
  };

  const shown = skin && code?.id === skin.id ? code.text : undefined;
  return (
    <Dialog
      open={skin !== undefined}
      onClose={onClose}
      title={skin ? t('skinEditor.shareTitle', { name: skin.name }) : ''}
      testId="skin-share"
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <button
            type="button"
            className={secondaryButton}
            onClick={() => void saveFile()}
            data-testid="skin-share-file"
          >
            {t('skinEditor.shareFile')}
          </button>
          <p className="text-sm text-muted-foreground">
            {t(
              skin?.image
                ? 'skinEditor.shareFileImage'
                : 'skinEditor.shareFileHelp',
            )}
          </p>
        </div>
        {shown && shown.length <= MAX_CODE_LENGTH && (
          <ShowCode
            code={shown}
            title={t('skinEditor.shareCode')}
            testId="skin-share-code"
          />
        )}
      </div>
    </Dialog>
  );
}

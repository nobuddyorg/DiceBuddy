'use client';

import type { CSSProperties } from 'react';

import { useI18n } from '@/i18n/useI18n';
import { objectUrl } from '@/lib/objectUrl';
import type { Scheme } from '@/appearance/themes';

/**
 * A skin as the page would wear it, in one scheme: its pattern and light (and image, under its scrim), a card with its
 * ornaments, a heading and its flourish in its display face, quiet text, a figure in its numeral face, a button and a
 * link in its accent. It carries `data-skin`, so the skin's own rule (a <style> the editor keeps for the draft) styles
 * it exactly as it would style the page. A picture, so it is one image to a screen reader, named after the skin.
 */
export function SkinPreview({
  skinId,
  name,
  scheme,
  image,
  scrim,
  testId = 'skin-preview',
}: {
  skinId: string;
  name: string;
  scheme: Scheme;
  image?: Blob;
  scrim: number;
  testId?: string;
}) {
  const { t } = useI18n();
  return (
    <div
      role="img"
      aria-label={t('skinEditor.previewOf', { name })}
      className="skin-swatch relative overflow-hidden rounded-xl border border-border p-3 sm:p-4"
      data-skin={skinId}
      data-theme={scheme}
      data-testid={testId}
    >
      {image && (
        <div
          className="skin-image absolute inset-0"
          data-testid={`${testId}-image`}
          style={
            {
              '--skin-image': `url("${objectUrl(image)}")`,
              '--skin-scrim': scrim,
            } as CSSProperties
          }
        />
      )}
      <div className="relative space-y-3">
        <div>
          <p className="skin-preview-title text-xl leading-tight font-bold text-foreground">
            {name}
          </p>
          <span aria-hidden="true" className="skin-preview-divider" />
          <p className="mt-1 text-sm text-muted-foreground">
            {t('skinEditor.previewText')}
          </p>
        </div>
        <div className="surface flex items-end justify-between gap-3 p-3 pl-9">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-muted-foreground">
              {t('skinEditor.previewTotal')}
            </p>
            <p className="numeral display-num text-4xl leading-none font-semibold text-foreground">
              17
            </p>
            <p className="mt-1 text-xs text-accent underline">
              {t('skinEditor.previewLink')}
            </p>
          </div>
          <span className="inline-flex min-h-9 items-center rounded-lg bg-accent-fill px-3 text-sm font-semibold text-accent-fill-foreground shadow-[0_4px_12px_-4px_var(--accent-glow)]">
            {t('skinEditor.previewButton')}
          </span>
        </div>
      </div>
    </div>
  );
}

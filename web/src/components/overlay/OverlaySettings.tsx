'use client';

import { useId, useState } from 'react';

import { BASE_PATH, copyLink } from '@/components/palette/links';
import { Card } from '@/components/ui/Card';
import { secondaryButton } from '@/components/ui/classes';
import { Segmented } from '@/components/ui/Segmented';
import { Switch } from '@/components/ui/Switch';
import { useI18n } from '@/i18n/useI18n';
import { useClientValue } from '@/lib/useClientValue';
import { useTheme } from '@/appearance/useTheme';
import { useAppState } from '@/state/AppState';

import {
  DEFAULT_OVERLAY_OPTIONS,
  LAYOUTS,
  overlayUrl,
  type Layout,
} from './options';

/**
 * Settings → Stream overlay: the layout and what a hidden roll shows, made into the address to paste into OBS as a
 * browser source, with the app's look of the moment in it.
 */
export function OverlaySettings() {
  const { t } = useI18n();
  const app = useAppState();
  const { resolved } = useTheme();
  const urlId = useId();
  const [layout, setLayout] = useState<Layout>(DEFAULT_OVERLAY_OPTIONS.layout);
  const [placeholder, setPlaceholder] = useState(false);
  const origin = useClientValue(() => window.location.origin, '');
  const url = overlayUrl(`${origin}${BASE_PATH}`, {
    layout,
    hidden: placeholder ? 'placeholder' : 'wait',
    theme: resolved,
    palette: app.settings.appearance.palette,
    accent: app.settings.appearance.accent,
  });

  return (
    <Card title={t('overlay.title')} testId="overlay-settings">
      <p className="mb-3 text-sm text-muted-foreground">{t('overlay.intro')}</p>
      <div className="space-y-3">
        <div>
          <p className="mb-2 text-sm font-semibold" aria-hidden="true">
            {t('overlay.layout')}
          </p>
          <Segmented<Layout>
            label={t('overlay.layout')}
            options={LAYOUTS.map((value) => ({
              value,
              label: t(`overlay.layouts.${value}`),
            }))}
            value={layout}
            onChange={setLayout}
            testId="overlay-layout"
          />
        </div>
        <Switch
          label={t('overlay.placeholder')}
          description={t('overlay.placeholderHelp')}
          checked={placeholder}
          onChange={setPlaceholder}
          testId="overlay-placeholder"
        />
        <div className="flex flex-col gap-1">
          <label htmlFor={urlId} className="text-sm font-semibold">
            {t('overlay.url')}
          </label>
          <input
            id={urlId}
            readOnly
            value={url}
            onFocus={(event) => event.target.select()}
            className="min-h-11 w-full rounded-lg border border-control-border bg-card px-3 font-mono text-sm"
            data-testid="overlay-url"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={secondaryButton}
            onClick={() => void copyLink(url, t)}
            data-testid="overlay-copy"
          >
            {t('overlay.copy')}
          </button>
          <a
            href={url}
            target="_blank"
            rel="noopener"
            className={secondaryButton}
            data-testid="overlay-open"
          >
            {t('overlay.open')}
          </a>
        </div>
        <p className="text-sm text-muted-foreground">{t('overlay.obs')}</p>
      </div>
    </Card>
  );
}

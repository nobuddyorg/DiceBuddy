'use client';

import type { Pool } from '@/engine/dice';
import { useI18n } from '@/i18n/useI18n';
import { useAppState } from '@/state/AppState';
import { worthSaving } from '@/state/rolls';

import { quietButton, secondaryButton } from '../ui/classes';

/**
 * Under the pool builder, while favourites are switched off: a set worth keeping (mixed dice or more than five) gets a
 * quiet offer to switch them on. Waved away once, it stays away.
 */
export function SaveSetHint({ pool }: { pool: Pool | undefined }) {
  const { t } = useI18n();
  const app = useAppState();
  if (
    !app.ready ||
    !pool ||
    app.settings.features.favourites ||
    app.settings.favouritesHintDismissed ||
    !worthSaving(pool)
  )
    return null;
  return (
    <div
      className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
      data-testid="save-set-hint"
    >
      <p className="min-w-48 flex-1">
        <span className="font-semibold">{t('builder.saveHint')}</span>{' '}
        <span className="text-muted-foreground">
          {t('builder.saveHintText')}
        </span>
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          className={quietButton}
          onClick={() => app.updateSettings({ favouritesHintDismissed: true })}
          data-testid="save-set-dismiss"
        >
          {t('builder.saveHintDismiss')}
        </button>
        <button
          type="button"
          className={secondaryButton}
          onClick={() => app.setFeature('favourites', true)}
          data-testid="save-set-enable"
        >
          {t('builder.saveHintEnable')}
        </button>
      </div>
    </div>
  );
}

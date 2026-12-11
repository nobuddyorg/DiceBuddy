'use client';

import { useI18n } from '@/i18n/useI18n';

/** A quiet tag on what the odds lab adds, so it reads as the extra switched on in Settings. */
export function LabBadge() {
  const { t } = useI18n();
  return (
    <span className="rounded-full border border-border px-2 py-0.5 text-xs font-semibold text-muted-foreground">
      {t('oddsLab.badge')}
    </span>
  );
}

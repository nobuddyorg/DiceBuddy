'use client';

import { SkinWorkshop } from '@/components/skins/SkinWorkshop';
import { useI18n } from '@/i18n/useI18n';

/** Settings → Appearance → Your skins: the skin editor, a page of its own so it has room on a phone. */
export default function SkinsPage() {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold">{t('skinEditor.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('skinEditor.intro')}</p>
      </div>
      <SkinWorkshop />
    </div>
  );
}

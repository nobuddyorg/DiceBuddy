'use client';

import Link from 'next/link';

import { Card } from '@/components/ui/Card';
import { useI18n } from '@/i18n/useI18n';

const SECTIONS = [
  'claim',
  'stored',
  'where',
  'delete',
  'share',
  'stun',
  'bluetooth',
  'camera',
] as const;

export default function PrivacyPage() {
  const { t } = useI18n();
  return (
    <div className="space-y-4" data-testid="privacy-page">
      <h1 className="text-2xl font-bold">{t('privacy.title')}</h1>
      {SECTIONS.map((section) => (
        <Card key={section} title={t(`privacy.${section}.title`)}>
          <p className="whitespace-pre-line text-sm leading-relaxed">
            {t(`privacy.${section}.text`)}
          </p>
        </Card>
      ))}
      <p className="text-sm">
        <Link href="/settings/" className="font-semibold text-accent underline">
          {t('privacy.toSettings')}
        </Link>
      </p>
      <p className="text-xs text-muted-foreground">
        {t('help.version')}: {process.env.NEXT_PUBLIC_APP_VERSION}
      </p>
    </div>
  );
}

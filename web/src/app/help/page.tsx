'use client';

import Link from 'next/link';

import { ShortcutList } from '@/components/palette/ShortcutSheet';
import { Card } from '@/components/ui/Card';
import { useI18n } from '@/i18n/useI18n';

const SECTIONS = [
  'roll',
  'notation',
  'session',
  'calculator',
  'dice',
  'learn',
  'table',
  'overlay',
  'timer',
  'share',
  'power',
  'links',
  'offline',
] as const;

export default function HelpPage() {
  const { t } = useI18n();
  return (
    <div className="space-y-4" data-testid="help-page">
      <h1 className="text-2xl font-bold">{t('help.title')}</h1>
      <p>{t('help.intro')}</p>
      <p data-testid="help-extras">
        {t('help.extras')}{' '}
        <Link
          href="/settings/#features"
          className="font-semibold text-accent underline"
          data-testid="help-features-link"
        >
          {t('help.extrasLink')}
        </Link>
      </p>
      {SECTIONS.map((section) => (
        <Card key={section} title={t(`help.${section}.title`)}>
          <p className="whitespace-pre-line text-sm leading-relaxed">
            {t(`help.${section}.text`)}
          </p>
        </Card>
      ))}
      <Card title={t('shortcuts.title')} testId="help-shortcuts">
        <p className="mb-3 text-sm text-muted-foreground">
          {t('shortcuts.intro')}
        </p>
        <ShortcutList />
      </Card>
      <Card title={t('help.about')}>
        <p className="text-sm">
          {t('help.version')}:{' '}
          <span className="font-mono" data-testid="app-version">
            {process.env.NEXT_PUBLIC_APP_VERSION}
          </span>
        </p>
        <p className="mt-2 text-sm">
          <Link
            href="/privacy/"
            className="font-semibold text-accent underline"
            data-testid="privacy-link"
          >
            {t('privacy.title')}
          </Link>
          {' · '}
          <a
            href="https://nobuddy.org/about"
            className="font-semibold text-accent underline"
            rel="noopener noreferrer"
            data-testid="legal-link"
          >
            {t('help.legal')}
          </a>
          {' · '}
          <a
            href="https://github.com/nobuddyorg/DiceBuddy"
            className="font-semibold text-accent underline"
            rel="noopener noreferrer"
          >
            GitHub
          </a>
        </p>
      </Card>
    </div>
  );
}

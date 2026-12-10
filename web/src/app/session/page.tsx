'use client';

import Link from 'next/link';

import { Evaluation } from '@/components/session/Evaluation';
import { JailSuggestions } from '@/components/session/JailSuggestions';
import { PlayersPanel } from '@/components/session/PlayersPanel';
import { RollLog } from '@/components/session/RollLog';
import { SessionCard } from '@/components/session/SessionCard';
import { SessionPicker } from '@/components/session/SessionPicker';
import { Card } from '@/components/ui/Card';
import { secondaryButton } from '@/components/ui/classes';
import { useI18n } from '@/i18n/useI18n';
import { useAppState } from '@/state/AppState';

export default function SessionPage() {
  const { t } = useI18n();
  const app = useAppState();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t('session.title')}</h1>
      <Card
        title={app.session?.name ?? t('session.none')}
        testId="session-card-picker"
      >
        <SessionPicker />
      </Card>
      <Card title={t('players.title')}>
        <PlayersPanel />
      </Card>
      <Card
        title={t('session.log')}
        actions={
          <span className="text-sm text-muted-foreground tabular">
            {t('session.rollCount', { count: app.rolls.length })}
          </span>
        }
      >
        <RollLog />
      </Card>
      <section aria-labelledby="evaluation-heading" className="space-y-3">
        <h2 id="evaluation-heading" className="text-xl font-bold">
          {t('session.evaluation')}
        </h2>
        <Evaluation />
      </section>
      {app.rolls.length > 0 && (
        <Card title={t('card.title')}>
          <SessionCard />
          <JailSuggestions />
        </Card>
      )}
      <Link
        href="/stats/"
        className={`${secondaryButton} w-full`}
        data-testid="stats-link"
      >
        {t('stats.open')}
      </Link>
      <Link
        href="/share/"
        className={`${secondaryButton} w-full`}
        data-testid="share-link"
      >
        {t('share.open')}
      </Link>
    </div>
  );
}

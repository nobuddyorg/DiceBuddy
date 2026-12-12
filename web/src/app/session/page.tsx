'use client';

import Link from 'next/link';

import { AnimatedNumber } from '@/components/fx/AnimatedNumber';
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
  const { t, tCount } = useI18n();
  const app = useAppState();
  const features = app.settings.features;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t('session.title')}</h1>
      <Card
        title={app.session?.name ?? t('session.none')}
        testId="session-card-picker"
      >
        <SessionPicker />
      </Card>
      {features.players && (
        <Card title={t('players.title')}>
          <PlayersPanel />
        </Card>
      )}
      <Card
        title={t('session.log')}
        actions={
          <span className="text-sm text-muted-foreground">
            <AnimatedNumber
              value={app.rolls.length}
              format={(count) => tCount('session.rollCount', count)}
            />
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
      {features.sessionCard && app.rolls.length > 0 && (
        <Card title={t('card.title')}>
          <SessionCard />
          <JailSuggestions />
        </Card>
      )}
      {features.startPlayer && (
        <Link
          href="/pick/"
          className={`${secondaryButton} w-full`}
          data-testid="pick-link"
        >
          {t('pick.open')}
        </Link>
      )}
      {features.turnTimer && (
        <Link
          href="/timer/"
          className={`${secondaryButton} w-full`}
          data-testid="timer-link"
        >
          {t('timer.open')}
        </Link>
      )}
      {features.stats && (
        <Link
          href="/stats/"
          className={`${secondaryButton} w-full`}
          data-testid="stats-link"
        >
          {t('stats.open')}
        </Link>
      )}
      {features.trophies && (
        <Link
          href="/trophies/"
          className={`${secondaryButton} w-full`}
          data-testid="trophies-link"
        >
          {t('trophies.open')}
        </Link>
      )}
      {features.share && (
        <Link
          href="/share/"
          className={`${secondaryButton} w-full`}
          data-testid="share-link"
        >
          {t('share.open')}
        </Link>
      )}
    </div>
  );
}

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
  // The session's other pages: for the table, before and during the game, and for looking back.
  const atTable = [
    features.startPlayer && {
      href: '/pick/',
      label: t('pick.open'),
      testId: 'pick-link',
    },
    features.turnTimer && {
      href: '/timer/',
      label: t('timer.open'),
      testId: 'timer-link',
    },
    features.share && {
      href: '/share/',
      label: t('share.open'),
      testId: 'share-link',
    },
  ].filter((link) => link !== false);
  const lookBack = [
    features.stats && {
      href: '/stats/',
      label: t('stats.open'),
      testId: 'stats-link',
    },
    features.trophies && {
      href: '/trophies/',
      label: t('trophies.open'),
      testId: 'trophies-link',
    },
  ].filter((link) => link !== false);
  const linkTo = (link: { href: string; label: string; testId: string }) => (
    <Link
      key={link.href}
      href={link.href}
      className={`${secondaryButton} w-full`}
      data-testid={link.testId}
    >
      {link.label}
    </Link>
  );
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t('session.title')}</h1>
      {/* On a wide screen the session and its rolls on the left, the evaluation beside them. */}
      <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
        <div className="space-y-4">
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
          {/* What a table needs as the game starts – who goes first, the clock, other devices – right under who plays,
              not under the charts, where a long session pushes it out of reach. */}
          {atTable.length > 0 && (
            <nav
              aria-label={t('session.atTable')}
              className="grid gap-2 sm:grid-cols-3"
              data-testid="session-table-tools"
            >
              {atTable.map(linkTo)}
            </nav>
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
        </div>
        <div className="space-y-4">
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
        </div>
      </div>
      {lookBack.length > 0 && (
        <nav
          aria-label={t('session.lookBack')}
          className="grid gap-2 sm:grid-cols-2"
        >
          {lookBack.map(linkTo)}
        </nav>
      )}
    </div>
  );
}

'use client';

import Link from 'next/link';

import { AnimatedNumber } from '@/components/fx/AnimatedNumber';
import { Evaluation } from '@/components/session/Evaluation';
import { JailSuggestions } from '@/components/session/JailSuggestions';
import { PlayersPanel } from '@/components/session/PlayersPanel';
import { RollLog } from '@/components/session/RollLog';
import { SessionCard } from '@/components/session/SessionCard';
import { SessionPicker } from '@/components/session/SessionPicker';
import { useWideLayout } from '@/components/shell/widePages';
import { Card } from '@/components/ui/Card';
import { secondaryButton } from '@/components/ui/classes';
import { useI18n } from '@/i18n/useI18n';
import { useAppState } from '@/state/AppState';

export default function SessionPage() {
  const { t, tCount } = useI18n();
  const app = useAppState();
  const wide = useWideLayout();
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
  const picker = (
    <Card
      title={app.session?.name ?? t('session.none')}
      testId="session-card-picker"
    >
      <SessionPicker />
    </Card>
  );
  const players = features.players && (
    <Card title={t('players.title')}>
      <PlayersPanel />
    </Card>
  );
  const log = (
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
  );
  const sessionCard = features.sessionCard && app.rolls.length > 0 && (
    <Card title={t('card.title')}>
      <SessionCard />
      <JailSuggestions />
    </Card>
  );

  // A wide screen: a dashboard. The session and who plays beside the log, the evaluation's cards two by two under
  // them, and the session card with the ways to look back at the end. The table's tools sit by the title.
  if (wide)
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="text-2xl font-bold tracking-tight">
            {t('session.title')}
          </h1>
          <span className="flex-1" />
          {atTable.length > 0 && (
            <nav
              aria-label={t('session.atTable')}
              className="flex flex-wrap gap-2"
              data-testid="session-table-tools"
            >
              {atTable.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={secondaryButton}
                  data-testid={link.testId}
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          )}
        </div>
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div className="min-w-0 space-y-5">
            {picker}
            {players}
          </div>
          <div className="min-w-0">{log}</div>
        </div>
        <section aria-labelledby="evaluation-heading" className="space-y-3">
          <h2 id="evaluation-heading" className="text-xl font-bold">
            {t('session.evaluation')}
          </h2>
          <Evaluation wide />
        </section>
        {(sessionCard || lookBack.length > 0) && (
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="min-w-0">{sessionCard}</div>
            {lookBack.length > 0 && (
              <nav
                aria-label={t('session.lookBack')}
                className="grid gap-2 sm:grid-cols-2"
              >
                {lookBack.map(linkTo)}
              </nav>
            )}
          </div>
        )}
      </div>
    );

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t('session.title')}</h1>
      {picker}
      {players}
      {/* What a table needs as the game starts – who goes first, the clock, other devices – right under who plays, not
          under the charts, where a long session pushes it out of reach. */}
      {atTable.length > 0 && (
        <nav
          aria-label={t('session.atTable')}
          className="grid gap-2 sm:grid-cols-3"
          data-testid="session-table-tools"
        >
          {atTable.map(linkTo)}
        </nav>
      )}
      {log}
      <section aria-labelledby="evaluation-heading" className="space-y-3">
        <h2 id="evaluation-heading" className="text-xl font-bold">
          {t('session.evaluation')}
        </h2>
        <Evaluation />
      </section>
      {sessionCard}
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

'use client';

import Link from 'next/link';

import { AnimatedNumber } from '@/components/fx/AnimatedNumber';
import {
  Evaluation,
  LuckCurve,
  Notable,
  PlayerLuck,
  RolledVsExpected,
} from '@/components/session/Evaluation';
import { JailSuggestions } from '@/components/session/JailSuggestions';
import { PlayersPanel } from '@/components/session/PlayersPanel';
import { RollLog } from '@/components/session/RollLog';
import { SessionCard } from '@/components/session/SessionCard';
import { SessionPicker } from '@/components/session/SessionPicker';
import { SummaryTiles } from '@/components/session/wide/SummaryTiles';
import { useWideLayout } from '@/components/shell/widePages';
import { Card } from '@/components/ui/Card';
import { secondaryButton } from '@/components/ui/classes';
import { useI18n } from '@/i18n/useI18n';
import { useAppState } from '@/state/AppState';
import { playerLuck as playerLuck_ } from '@/state/evaluation';
import { scoredRolls } from '@/state/rolls';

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
      // On the wide dashboard the session's name is the page's heading already.
      title={
        wide ? t('session.title') : (app.session?.name ?? t('session.none'))
      }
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

  // Cards in a dashboard row stretch to the row's height.
  const fill = 'min-w-0 [&>section]:h-full';
  const playerLuck = playerLuck_(app.rolls, app.players).some(
    (entry) => entry.luck.rolls > 0,
  );
  // The session's own cards at the end, on the same thirds as the dashboard above; the ways to look back under them.
  const bottom = [picker, players, sessionCard].filter(Boolean);
  const span = (index: number) =>
    bottom.length === 1
      ? 'md:col-span-2 xl:col-span-3'
      : bottom.length === 2
        ? index === 1
          ? 'xl:col-span-2'
          : ''
        : index === 2
          ? 'md:col-span-2 xl:col-span-1'
          : '';

  // A wide screen: a dashboard. The session's name with the table's tools; the session at a glance; what was rolled
  // against what was expected beside how luck ran; the log across the page; and keeping the session, who plays and the
  // ways to look back at the end.
  if (wide)
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight [overflow-wrap:anywhere]">
              {app.session?.name ?? t('session.title')}
            </h1>
            <p className="text-sm text-muted-foreground">
              {t('session.title')} ·{' '}
              <AnimatedNumber
                value={app.rolls.length}
                format={(count) => tCount('session.rollCount', count)}
              />
            </p>
          </div>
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
        <section aria-labelledby="evaluation-heading" className="space-y-5">
          <h2 id="evaluation-heading" className="sr-only">
            {t('session.evaluation')}
          </h2>
          {scoredRolls(app.rolls).length > 0 ? (
            <div className="space-y-5" data-testid="evaluation">
              <SummaryTiles />
              {/* In rows, so cards side by side share their top and bottom edges. */}
              <div className="grid gap-5 xl:grid-cols-3">
                <div className={`${fill} xl:col-span-2`}>
                  <RolledVsExpected />
                </div>
                <div className={fill}>
                  <LuckCurve />
                </div>
                <div
                  className={`${fill} ${playerLuck ? 'xl:col-span-2' : 'xl:col-span-3'}`}
                >
                  <Notable />
                </div>
                {playerLuck && (
                  <div className={fill}>
                    <PlayerLuck />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <Evaluation />
          )}
        </section>
        {log}
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {bottom.map((cell, index) => (
            <div key={index} className={`${fill} ${span(index)}`}>
              {cell}
            </div>
          ))}
        </div>
        {lookBack.length > 0 && (
          <nav
            aria-label={t('session.lookBack')}
            className="grid gap-x-5 gap-y-2 sm:grid-cols-2 xl:grid-cols-3"
          >
            {lookBack.map(linkTo)}
          </nav>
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

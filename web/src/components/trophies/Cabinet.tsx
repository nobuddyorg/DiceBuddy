'use client';

import { useEffect, useMemo, useState } from 'react';

import { oneIn } from '@/engine/odds';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatPercent } from '@/lib/format';
import { useClientValue } from '@/lib/useClientValue';
import { useAppState } from '@/state/AppState';
import { cachedSumDistribution } from '@/state/rolls';
import {
  milestones,
  moments,
  momentTier,
  MOMENT_THRESHOLD,
  type Milestone,
  type Moment,
} from '@/state/trophies';
import { useAllRolls } from '@/state/useAllRolls';

import { shareCard } from '../session/cardCanvas';
import { Card } from '../ui/Card';
import { quietButton, secondaryButton } from '../ui/classes';
import { Formula, InfoButton, Inputs } from '../ui/Info';
import { drawMomentCard } from './momentCanvas';

/** The cabinet opens with this many moments; the rest are one tap away. */
const FIRST = 10;

type Translate = ReturnType<typeof useI18n>['t'];

/** The moment's kind as a heading: "All maximums", "Streak below the average". */
function kindLabel(moment: Moment, t: Translate): string {
  if (moment.kind === 'streak')
    return t(
      moment.direction === 'high'
        ? 'trophies.kind.streakHigh'
        : 'trophies.kind.streakLow',
    );
  return t(`trophies.kind.${moment.kind}`);
}

/** What happened, in a sentence: "18 on 3d6: all 3 dice on their highest face". */
function describe(moment: Moment, t: Translate, locale: string): string {
  const pool = moment.pools.join(', ');
  switch (moment.kind) {
    case 'rareTotal':
      return t(
        moment.direction === 'high'
          ? 'trophies.describe.rareTotalHigh'
          : 'trophies.describe.rareTotalLow',
        { total: moment.total, pool },
      );
    case 'allMax':
    case 'allMin':
      return t(`trophies.describe.${moment.kind}`, {
        total: moment.total,
        pool,
        dice: moment.dice,
      });
    case 'streak':
      return t(
        moment.direction === 'high'
          ? 'trophies.describe.streakHigh'
          : 'trophies.describe.streakLow',
        { length: moment.length, rolls: moment.rolls },
      );
    case 'session':
      return t('trophies.describe.session', {
        sum: moment.sum,
        rolls: moment.rolls,
        expected: formatNumber(moment.expected, locale, 1),
      });
  }
}

/** The moment a link's hash names; a hash that is no valid escape (a mangled link) names none. */
function linkedMoment(hash: string): string {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return '';
  }
}

/** Your rarest moments, each with its exact odds and a card to share, and the milestones reached on the way. */
export function Cabinet() {
  const { t, locale } = useI18n();
  const app = useAppState();
  const { rolls, players, loaded } = useAllRolls();
  const data = useMemo(
    () => ({ rolls, players, sessions: app.sessions, dice: app.namedDice }),
    [rolls, players, app.sessions, app.namedDice],
  );
  const list = useMemo(() => moments(data), [data]);
  const reached = useMemo(() => milestones(data), [data]);
  const [showAll, setShowAll] = useState(false);
  const [status, setStatus] = useState('');
  // A link to one moment (from a rare roll's callout) opens the cabinet far enough to show it.
  const target = useClientValue(() => linkedMoment(window.location.hash), '');
  const targetIndex = list.findIndex((moment) => moment.id === target);
  const expanded = showAll || targetIndex >= FIRST;
  const shown = expanded ? list : list.slice(0, FIRST);

  useEffect(() => {
    if (targetIndex >= 0)
      document.getElementById(target)?.scrollIntoView({ block: 'center' });
  }, [target, targetIndex]);

  const sessionName = (id: string) =>
    app.sessions.find((session) => session.id === id)?.name;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });

  const share = async (moment: Moment) => {
    const session = sessionName(moment.sessionId);
    const lines = [
      describe(moment, t, locale),
      [moment.player, date.format(moment.time)].filter(Boolean).join(' · '),
      ...(session ? [session] : []),
    ];
    // A single roll's card shows where it landed in its pool's distribution.
    const pool =
      moment.kind === 'streak' || moment.kind === 'session'
        ? undefined
        : rolls.find((roll) => roll.id === moment.rollId)?.pool;
    const distribution = pool && cachedSumDistribution(pool);
    const canvas = document.createElement('canvas');
    drawMomentCard(
      canvas,
      {
        kind: kindLabel(moment, t),
        odds: t('trophies.odds', {
          n: formatNumber(oneIn(moment.probability), locale),
        }),
        exact: formatPercent(moment.probability, locale),
        lines,
      },
      distribution && 'total' in moment
        ? { distribution, total: moment.total, direction: moment.direction }
        : undefined,
    );
    const shared = await shareCard(
      canvas,
      `${kindLabel(moment, t)}-${new Date(moment.time).toISOString().slice(0, 10)}`,
      kindLabel(moment, t),
    );
    if (shared)
      setStatus(t(shared === 'shared' ? 'card.shared' : 'card.downloaded'));
  };

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t('trophies.title')}</h1>
      <div className="flex items-start justify-between gap-2">
        <p className="text-muted-foreground">{t('trophies.intro')}</p>
        <InfoButton title={t('trophies.rulesTitle')}>
          <p>{t('trophies.rules')}</p>
          <p>{t('trophies.rulesCounted')}</p>
        </InfoButton>
      </div>

      <Card
        title={t('trophies.moments')}
        testId="trophy-moments"
        actions={
          list.length > 0 && (
            <span className="text-sm text-muted-foreground tabular">
              {formatNumber(list.length, locale)}
            </span>
          )
        }
      >
        {loaded && list.length === 0 && (
          <p className="text-muted-foreground" data-testid="trophies-empty">
            {t('trophies.empty')}
          </p>
        )}
        <ul className="space-y-3">
          {shown.map((moment) => (
            <li
              key={moment.id}
              id={moment.id}
              className="scroll-mt-24 space-y-2 rounded-lg border border-border p-3 target:border-accent target:ring-2 target:ring-accent"
              data-testid="trophy-moment"
              data-kind={moment.kind}
            >
              <div
                className="flex items-start justify-between gap-2"
                data-figure
              >
                <div className="min-w-0">
                  <div className="eyebrow flex flex-wrap items-center gap-x-2">
                    <span>{kindLabel(moment, t)}</span>
                    <span
                      className="rounded-full border border-accent px-2 text-accent"
                      data-testid="trophy-tier"
                    >
                      {t('trophies.tier', {
                        n: formatNumber(momentTier(moment.probability), locale),
                      })}
                    </span>
                  </div>
                  <p
                    className="tabular mt-0.5 text-xl font-semibold tracking-tight"
                    data-testid="trophy-odds"
                  >
                    {t('trophies.odds', {
                      n: formatNumber(oneIn(moment.probability), locale),
                    })}
                  </p>
                  <p className="font-semibold">{describe(moment, t, locale)}</p>
                </div>
                <MomentInfo moment={moment} />
              </div>
              <p className="text-sm text-muted-foreground">
                {[
                  formatPercent(moment.probability, locale),
                  moment.player,
                  date.format(moment.time),
                  sessionName(moment.sessionId),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <button
                type="button"
                className={secondaryButton}
                onClick={() => void share(moment)}
                aria-label={t('trophies.shareLabel', {
                  what: `${kindLabel(moment, t)}, ${describe(moment, t, locale)}`,
                })}
                data-testid="trophy-share"
              >
                {t('trophies.share')}
              </button>
            </li>
          ))}
        </ul>
        {!expanded && list.length > FIRST && (
          <button
            type="button"
            className={`${quietButton} mt-3`}
            onClick={() => setShowAll(true)}
            data-testid="trophies-show-all"
          >
            {t('trophies.showAll', { count: list.length })}
          </button>
        )}
        <p role="status" className="mt-2 text-sm">
          {status}
        </p>
      </Card>

      {reached.length > 0 && <Milestones list={reached} />}
    </div>
  );
}

/** How the moment's chance was worked out, with the figures that went in. */
function MomentInfo({ moment }: { moment: Moment }) {
  const { t, locale } = useI18n();
  const chance = formatPercent(moment.probability, locale);
  const odds = `1 : ${formatNumber(oneIn(moment.probability), locale)}`;
  const common: [string, string][] = [
    [t('trophies.pools'), moment.pools.join(', ')],
    [t('trophies.exact'), chance],
    [t('explain.oneIn'), odds],
  ];
  if (moment.kind === 'streak')
    return (
      <InfoButton title={kindLabel(moment, t)}>
        <p>{t('trophies.explain.streak')}</p>
        <Formula>{`P(run ≥ ${moment.length} in ${moment.rolls} rolls)`}</Formula>
        <Inputs
          rows={[
            [t('trophies.explain.run'), String(moment.length)],
            [t('trophies.explain.rolls'), String(moment.rolls)],
            ...common,
          ]}
        />
      </InfoButton>
    );
  if (moment.kind === 'session')
    return (
      <InfoButton title={kindLabel(moment, t)}>
        <p>{t('trophies.explain.session')}</p>
        <Formula>{`P(S ≥ ${moment.sum}), E[S] = ${formatNumber(moment.expected, locale, 1)}`}</Formula>
        <Inputs
          rows={[
            [t('trophies.explain.sum'), String(moment.sum)],
            [
              t('trophies.explain.expected'),
              formatNumber(moment.expected, locale, 1),
            ],
            [t('trophies.explain.rolls'), String(moment.rolls)],
            ...common,
          ]}
        />
      </InfoButton>
    );
  return (
    <InfoButton title={kindLabel(moment, t)}>
      <p>{t('trophies.explain.rareTotal')}</p>
      {moment.kind !== 'rareTotal' && <p>{t('trophies.explain.allSame')}</p>}
      <Formula>
        {moment.kind === 'rareTotal'
          ? `min(P(X ≥ x), P(X ≤ x)) ≤ ${formatPercent(MOMENT_THRESHOLD, locale)}`
          : 'P = Π P(die i on its extreme face)'}
      </Formula>
      <Inputs rows={[[t('explain.value'), String(moment.total)], ...common]} />
    </InfoButton>
  );
}

/** What was reached on the way, said once and quietly: no progress bars, nothing about what comes next. */
function Milestones({ list }: { list: readonly Milestone[] }) {
  const { t, locale } = useI18n();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  return (
    <Card title={t('trophies.milestones')} testId="trophy-milestones">
      <ul className="space-y-1 text-sm text-muted-foreground">
        {list.map((milestone) => (
          <li key={milestone.id} data-testid="trophy-milestone">
            {milestone.kind === 'fairDie'
              ? t('trophies.milestone.fairDie', {
                  die: milestone.die,
                  results: milestone.results,
                })
              : t(`trophies.milestone.${milestone.kind}`, {
                  count: milestone.count,
                })}
            {' · '}
            {date.format(milestone.time)}
          </li>
        ))}
      </ul>
    </Card>
  );
}

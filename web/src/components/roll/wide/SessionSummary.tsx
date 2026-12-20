'use client';

import Link from 'next/link';

import { AnimatedNumber } from '@/components/fx/AnimatedNumber';
import { RollLog } from '@/components/session/RollLog';
import { sessionLuck } from '@/engine/luck';
import { useI18n } from '@/i18n/useI18n';
import { formatPercent } from '@/lib/format';
import { useAppState } from '@/state/AppState';
import { scoredRolls } from '@/state/rolls';

import { card } from '../../ui/classes';

/**
 * Beside the tray on a wide screen: the session the rolls land in, how many there are and how lucky they ran, and the
 * log itself, newest first, so a table sees what came before without leaving the page.
 */
export function SessionSummary() {
  const { t, tCount, locale } = useI18n();
  const app = useAppState();
  const scored = scoredRolls(app.rolls);
  const luck = scored.length > 0 ? sessionLuck(scored) : undefined;
  return (
    <section
      className={`${card} space-y-4`}
      aria-labelledby="roll-session-heading"
      data-testid="roll-session"
    >
      <div>
        <div className="eyebrow">{t('roll.thisSession')}</div>
        <h2
          id="roll-session-heading"
          className="text-lg font-semibold tracking-tight [overflow-wrap:anywhere]"
        >
          {app.session?.name ?? t('session.none')}
        </h2>
        <Link
          href="/session/"
          className="mt-0.5 inline-flex min-h-8 items-center text-sm font-semibold text-accent underline-offset-2 hover:underline"
          data-testid="roll-session-link"
        >
          {t('roll.openSession')}
          <span aria-hidden="true">&nbsp;→</span>
        </Link>
      </div>
      <dl className="grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-muted px-3 py-2.5">
          <dt className="eyebrow">{t('session.log')}</dt>
          <dd className="text-2xl font-semibold tracking-tight tabular">
            <AnimatedNumber
              value={app.rolls.length}
              format={(count) => String(count)}
            />
            <span className="sr-only">
              {' '}
              {tCount('session.rollCount', app.rolls.length)}
            </span>
          </dd>
        </div>
        <div className="rounded-lg bg-muted px-3 py-2.5">
          <dt className="eyebrow">{t('luck.percentile')}</dt>
          <dd
            className="text-2xl font-semibold tracking-tight tabular"
            data-testid="roll-session-luck"
          >
            {luck ? formatPercent(luck.percentile, locale) : '–'}
          </dd>
        </div>
      </dl>
      <RollLog goRoll={false} forTable />
    </section>
  );
}

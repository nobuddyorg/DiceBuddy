'use client';

import { AnimatedNumber } from '@/components/fx/AnimatedNumber';
import { sessionLuck } from '@/engine/luck';
import { formatPool } from '@/engine/notation';
import { oneIn } from '@/engine/odds';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber } from '@/lib/format';
import { useAppState } from '@/state/AppState';
import { rarestRoll } from '@/state/card';
import { rollsByPool, scoredRolls } from '@/state/rolls';

import { Card } from '../../ui/Card';
import { card } from '../../ui/classes';
import { LuckMeter } from '../LuckMeter';

const eyebrow =
  'text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground';

/**
 * The session at a glance, along the top of the wide dashboard: luck (the meter with its figures and their formulas), how
 * many rolls of which pool, and the rarest roll.
 */
export function SummaryTiles() {
  const { t, tCount, locale } = useI18n();
  const app = useAppState();
  const scored = scoredRolls(app.rolls);
  if (scored.length === 0) return null;
  const most = rollsByPool(app.rolls)
    .slice()
    .sort((a, b) => b.rolls.length - a.rolls.length)[0];
  const rarest = rarestRoll(app.rolls);
  const rarestPlayer =
    rarest?.roll.playerId &&
    app.players.find((player) => player.id === rarest.roll.playerId)?.name;
  return (
    <div
      className="grid items-stretch gap-5 md:grid-cols-3"
      data-testid="session-summary"
    >
      <div className="min-w-0 md:col-span-2 [&>section]:h-full">
        <Card title={t('luck.title')} headingLevel={3}>
          <LuckMeter luck={sessionLuck(scored)} />
        </Card>
      </div>
      <div className="flex min-w-0 flex-col gap-5">
        <section
          className={`${card} flex flex-1 flex-col justify-center gap-2`}
        >
          <h3 className={eyebrow}>{t('session.log')}</h3>
          <p className="text-4xl font-extrabold tabular-nums">
            <AnimatedNumber value={app.rolls.length} />
            <span className="sr-only">
              {' '}
              {tCount('session.rollCount', app.rolls.length)}
            </span>
          </p>
          {most && (
            <p className="text-sm text-muted-foreground">
              <span className="font-mono">{formatPool(most.pool)}</span> ·{' '}
              {formatNumber(most.rolls.length, locale)}×
            </p>
          )}
        </section>
        {rarest && (
          <section
            className={`${card} flex flex-1 flex-col justify-center gap-2`}
            data-testid="session-rarest"
          >
            <h3 className={eyebrow}>{t('stats.rarest')}</h3>
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-4xl font-extrabold tabular-nums">
                {rarest.roll.total}
              </span>
              <span className="text-sm text-muted-foreground">
                <span className="font-mono">{rarest.notation}</span>
                {rarestPlayer && ` · ${rarestPlayer}`}
              </span>
            </p>
            <p className="text-sm text-muted-foreground">
              {t('calculator.oneIn', {
                n: formatNumber(oneIn(rarest.probability), locale),
              })}
            </p>
          </section>
        )}
      </div>
    </div>
  );
}

'use client';

import Link from 'next/link';

import { poolModifier } from '@/engine/dice';
import { dieNotation } from '@/engine/notation';
import { oneIn, rarity, type TotalOdds } from '@/engine/odds';
import { useI18n } from '@/i18n/useI18n';
import { totalOf } from '@/engine/random';
import { formatModifierTerm, formatNumber, formatPercent } from '@/lib/format';
import { useAppState } from '@/state/AppState';
import {
  cachedRollOdds,
  diceGroups,
  GROUP_DICE_ABOVE,
  groupAtLeast,
  showGrouped,
} from '@/state/rolls';
import { rollMoment } from '@/state/trophies';
import type { RollRecord } from '@/storage/schema';

import { Figure, Formula, InfoButton, Inputs } from '../ui/Info';
import { DieTile } from './DieTile';
import { OddsExplanation } from './explanations';

/** The odds triple next to a result: exactly this, this or more, this or less, each with its explanation. */
export function OddsFigures({
  roll,
  odds,
  what,
  large,
}: {
  roll: RollRecord;
  odds: TotalOdds;
  what: string;
  large?: boolean;
}) {
  const { t, locale } = useI18n();
  const kinds = ['exactly', 'atLeast', 'atMost'] as const;
  return (
    <div className="@container/figures">
      <div
        className="grid grid-cols-3 divide-x divide-border rounded-lg border border-border @max-md/figures:grid-cols-1 @max-md/figures:divide-x-0 @max-md/figures:divide-y [&>*]:px-2.5 [&>*]:py-2.5"
        data-testid="roll-odds"
      >
        {kinds.map((kind) => (
          <Figure
            key={kind}
            label={t(`odds.${kind}`)}
            value={formatPercent(odds[kind], locale)}
            infoTitle={t(`odds.${kind}Title`, { what, value: odds.value })}
            info={
              <OddsExplanation
                pool={roll.pool}
                odds={odds}
                kind={kind}
                what={what}
              />
            }
            testId={`odds-${kind}`}
            large={large}
          />
        ))}
      </div>
    </div>
  );
}

/** The "Rare!" callout; `trophy` links a roll that made it into the trophy cabinet straight to its moment there. */
function RareCallout({ odds, trophy }: { odds: TotalOdds; trophy?: string }) {
  const { t, locale } = useI18n();
  const rare = rarity(odds);
  if (!rare.rare) return null;
  return (
    <div
      className="flex items-start justify-between gap-2 rounded-lg border border-accent bg-accent/10 px-3 py-2.5"
      data-figure
      data-testid="rare-callout"
    >
      <div>
        <p className="font-semibold">
          {t(rare.direction === 'high' ? 'roll.rareHigh' : 'roll.rareLow', {
            n: formatNumber(oneIn(rare.probability), locale),
          })}
        </p>
        {trophy && (
          <Link
            href={`/trophies/#${trophy}`}
            className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-accent underline"
            data-testid="rare-trophy-link"
          >
            {t('trophies.inCabinet')}
          </Link>
        )}
      </div>
      <RareInfo odds={odds} />
    </div>
  );
}

function RareInfo({ odds }: { odds: TotalOdds }) {
  const { t, locale } = useI18n();
  const rare = rarity(odds);
  return (
    <InfoButton title={t('roll.rareTitle')}>
      <p>{t('explain.rare')}</p>
      <Formula>{'min(P(X ≥ x), P(X ≤ x)) ≤ 5 %  →  1 / P'}</Formula>
      <Inputs
        rows={[
          [t('explain.value'), String(odds.value)],
          ['P(X ≥ x)', formatPercent(odds.atLeast, locale)],
          ['P(X ≤ x)', formatPercent(odds.atMost, locale)],
          [
            t('explain.oneIn'),
            `1 : ${formatNumber(oneIn(rare.probability), locale)}`,
          ],
        ]}
      />
    </InfoButton>
  );
}

/** A roll: each die's face, the total and how likely it was; covered until tapped when it was rolled hidden. */
export function RollResult({
  roll,
  revealed,
  onReveal,
  animate,
}: {
  roll: RollRecord;
  revealed: boolean;
  onReveal: () => void;
  animate: boolean;
}) {
  const { t, locale } = useI18n();
  const app = useAppState();
  const dice = roll.pool.entries.flatMap((entry) =>
    Array.from({ length: entry.count }, () => entry.die),
  );
  const odds = cachedRollOdds(roll);
  const modifier = poolModifier(roll.pool);
  const colourOf = (dieId: string) =>
    app.namedDice.find((die) => die.id === dieId)?.colour;

  if (roll.hidden && !revealed) {
    return (
      <button
        type="button"
        onClick={onReveal}
        className="flex min-h-40 w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-control-border bg-muted text-base font-semibold transition-colors hover:border-accent"
        data-testid="hidden-result"
      >
        <span
          aria-hidden="true"
          className="text-5xl font-semibold text-muted-foreground"
        >
          ?
        </span>
        {t('roll.tapToReveal')}
      </button>
    );
  }

  return (
    <div className="space-y-4" data-testid="roll-result">
      {showGrouped(roll.pool) ? (
        <DiceGroups roll={roll} animate={animate} />
      ) : (
        <div className="flex flex-wrap justify-center gap-3" aria-hidden="true">
          {roll.dice.map((outcome, index) => (
            <DieTile
              key={`${roll.id}-${index}`}
              face={outcome.face}
              label={dieNotation(dice[index])}
              colour={colourOf(outcome.dieId)}
              animate={animate}
            />
          ))}
        </div>
      )}
      {odds.kind === 'sum' ? (
        <>
          <p className="flex flex-col items-center">
            <span className="eyebrow">{t('roll.total')}</span>
            {/* A new roll, a new total: a skin turned all the way up strikes each one (themes/world.css `.struck`). */}
            <span
              key={roll.id}
              className={`numeral roll-total text-7xl leading-none font-semibold tracking-tighter tabular ${animate ? 'struck' : ''}`}
              data-testid="roll-total"
            >
              {formatNumber(odds.total.value, locale)}
            </span>
            {modifier !== 0 && (
              // The dice and the flat number apart: "= 13 + 1" under 14.
              <span
                className="mt-1 text-lg text-muted-foreground tabular"
                data-testid="roll-breakdown"
              >
                {'= '}
                {formatNumber(totalOf(roll.dice), locale)}
                {formatModifierTerm(modifier, locale)}
              </span>
            )}
          </p>
          <OddsFigures
            roll={roll}
            odds={odds.total}
            what={t('roll.theTotal')}
          />
          <RareCallout
            odds={odds.total}
            // A steered roll is no trophy: with the game master extra on no result links to the cabinet, so the
            // link missing under a steered rare roll gives nothing away.
            trophy={
              app.settings.features.trophies &&
              !app.settings.features.gameMaster
                ? rollMoment(roll)?.id
                : undefined
            }
          />
        </>
      ) : (
        odds.symbols.map((symbol) => (
          <div key={symbol.label} className="space-y-2">
            <p className="text-center text-lg font-semibold">
              {t('roll.symbolCount', {
                count: symbol.value,
                symbol: symbol.label,
              })}
            </p>
            <OddsFigures
              roll={roll}
              odds={symbol}
              what={t('roll.symbolWhat', { symbol: symbol.label })}
            />
            <RareCallout odds={symbol} />
          </div>
        ))
      )}
    </div>
  );
}

/**
 * A big or mixed roll by kind of die: "22d100 = 1,183" over its dice, with how likely that subtotal or more was. Groups
 * of more than ten dice get small tiles, so 47 dice take a few lines instead of a screenful.
 */
function DiceGroups({ roll, animate }: { roll: RollRecord; animate: boolean }) {
  const { t, locale } = useI18n();
  const app = useAppState();
  const colourOf = (dieId: string) =>
    app.namedDice.find((die) => die.id === dieId)?.colour;
  return (
    <ul
      className="divide-y divide-border rounded-lg border border-border"
      aria-label={t('roll.groups')}
      data-testid="dice-groups"
    >
      {diceGroups(roll).map((group, index) => {
        const notation = `${group.entry.count}${dieNotation(group.entry.die)}`;
        const atLeast = groupAtLeast(group);
        const small = group.dice.length > GROUP_DICE_ABOVE;
        return (
          <li
            key={`${roll.id}-${index}`}
            className="space-y-2 px-3 py-2.5"
            data-testid="dice-group"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <p className="font-semibold tabular">
                <span className="font-mono">{notation}</span>
                {group.subtotal !== undefined && (
                  <span data-testid="group-subtotal">
                    {' = '}
                    {formatNumber(group.subtotal, locale)}
                  </span>
                )}
              </p>
              {atLeast !== undefined && group.subtotal !== undefined && (
                <p
                  className="text-xs text-muted-foreground tabular"
                  data-testid="group-odds"
                >
                  {t('roll.groupAtLeast', {
                    value: formatNumber(group.subtotal, locale),
                    percent: formatPercent(atLeast, locale),
                  })}
                </p>
              )}
            </div>
            {/* One tumble per group, not per die: forty-seven animated tiles cost a phone a frame or two. */}
            <div
              className={`flex flex-wrap ${small ? 'gap-1' : 'gap-2'} ${animate ? 'tumble' : ''}`}
              aria-hidden="true"
            >
              {group.dice.map((outcome, die) => (
                <DieTile
                  key={`${roll.id}-${index}-${die}`}
                  face={outcome.face}
                  colour={colourOf(outcome.dieId)}
                  small={small}
                />
              ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** What a screen reader hears after a roll: the faces, the total and how likely it was. */
export function announcement(
  roll: RollRecord,
  t: ReturnType<typeof useI18n>['t'],
  locale: string,
): string {
  if (roll.hidden) return t('roll.hiddenAnnouncement');
  // "6, 7 + 1": the modifier after the faces, so the total adds up when read out.
  const faces =
    roll.dice.map((die) => String(die.face)).join(', ') +
    formatModifierTerm(poolModifier(roll.pool), locale);
  const odds = cachedRollOdds(roll);
  if (odds.kind === 'sum') {
    return t('roll.announcement', {
      faces,
      total: odds.total.value,
      chance: formatPercent(odds.total.exactly, locale),
    });
  }
  return t('roll.symbolAnnouncement', { faces });
}

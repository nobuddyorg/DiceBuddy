'use client';

import Link from 'next/link';

import { expandPool, poolModifier, poolSigns } from '@/engine/dice';
import { dieNotation, formatPool } from '@/engine/notation';
import { oneIn, rarity, type SymbolOdds, type TotalOdds } from '@/engine/odds';
import { useI18n } from '@/i18n/useI18n';
import { diceTotal } from '@/engine/random';
import {
  formatFace,
  formatModifierTerm,
  formatNumber,
  formatPercent,
  formatSum,
} from '@/lib/format';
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

/** A single word die's one figure: how likely the word it shows was. "At least" and "at most" one of it say no more. */
function WordChance({ roll, odds }: { roll: RollRecord; odds: SymbolOdds }) {
  const { t, locale } = useI18n();
  const what = t('roll.symbolWhat', { symbol: odds.label });
  return (
    <div
      className="rounded-lg border border-border px-2.5 py-2.5"
      data-testid="roll-odds"
    >
      <Figure
        label={`${t('dice.chance')} · ${odds.label}`}
        value={formatPercent(odds.exactly, locale)}
        infoTitle={t('odds.exactlyTitle', { what, value: odds.value })}
        info={
          <OddsExplanation
            pool={roll.pool}
            odds={odds}
            kind="exactly"
            what={what}
          />
        }
        testId="odds-exactly"
      />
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
  stage,
}: {
  roll: RollRecord;
  revealed: boolean;
  onReveal: () => void;
  animate: boolean;
  /** The wide screen's tray: the total and its odds along the top, the dice large in the middle. */
  stage?: boolean;
}) {
  const { t, locale } = useI18n();
  const app = useAppState();
  const dice = expandPool(roll.pool);
  const signs = poolSigns(roll.pool);
  const odds = cachedRollOdds(roll);
  const modifier = poolModifier(roll.pool);
  const colourOf = (dieId: string) =>
    app.namedDice.find((die) => die.id === dieId)?.colour;

  if (roll.hidden && !revealed) {
    return (
      <button
        type="button"
        onClick={onReveal}
        className={`flex w-full flex-col items-center ${stage ? 'min-h-72 bg-card' : 'min-h-40 bg-muted'} justify-center gap-2 rounded-lg border border-dashed border-control-border text-base font-semibold transition-colors hover:border-accent`}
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

  const diceView = showGrouped(roll.pool) ? (
    <DiceGroups roll={roll} animate={animate} stage={stage} />
  ) : (
    <div
      className={`flex flex-wrap justify-center ${stage ? 'gap-5' : 'gap-3'}`}
      aria-hidden="true"
    >
      {roll.dice.map((outcome, index) => (
        <DieTile
          key={`${roll.id}-${index}`}
          face={outcome.face}
          negative={signs[index] === -1}
          label={`${signs[index] === -1 ? '−' : ''}${dieNotation(dice[index])}`}
          colour={colourOf(outcome.dieId)}
          animate={animate}
          large={stage}
        />
      ))}
    </div>
  );
  const trophy =
    app.settings.features.trophies && !app.settings.features.gameMaster
      ? rollMoment(roll)?.id
      : undefined;

  if (odds.kind === 'sum') {
    const total = (
      <p className={`flex flex-col ${stage ? 'items-start' : 'items-center'}`}>
        <span className="eyebrow">
          {t('roll.total')}
          {stage && (
            <>
              {' · '}
              <span className="font-mono normal-case">
                {formatPool(roll.pool)}
              </span>
            </>
          )}
        </span>
        {/* A new roll, a new total: a skin turned all the way up strikes each one (themes/world.css `.struck`). */}
        <span
          key={roll.id}
          className={`numeral roll-total leading-none font-semibold tracking-tighter tabular ${stage ? 'text-8xl' : 'text-7xl'} ${animate ? 'struck' : ''}`}
          data-testid="roll-total"
        >
          {formatNumber(odds.total.value, locale)}
        </span>
        {modifier !== 0 && (
          <span
            className="mt-1 text-lg text-muted-foreground tabular"
            data-testid="roll-breakdown"
          >
            {'= '}
            {formatNumber(diceTotal(roll.pool, roll.dice), locale)}
            {formatModifierTerm(modifier, locale)}
          </span>
        )}
      </p>
    );
    const figures = (
      <OddsFigures roll={roll} odds={odds.total} what={t('roll.theTotal')} />
    );
    if (stage)
      return (
        <div className="flex flex-col gap-8" data-testid="roll-result">
          <div className="flex flex-wrap items-start justify-between gap-6">
            {total}
            <div className="w-full max-w-md rounded-lg bg-card">{figures}</div>
          </div>
          {diceView}
          <RareCallout odds={odds.total} trophy={trophy} />
        </div>
      );
    return (
      <div className="space-y-4" data-testid="roll-result">
        {diceView}
        {total}
        {figures}
        <RareCallout odds={odds.total} trophy={trophy} />
      </div>
    );
  }

  // One die that says yes or no: how likely that word was, not how often each word came up.
  const oneWord = dice.length === 1 && typeof roll.dice[0].face === 'string';
  return (
    <div
      className={stage ? 'flex flex-col gap-8' : 'space-y-4'}
      data-testid="roll-result"
    >
      {diceView}
      {odds.symbols.map((symbol) => (
        <div key={symbol.label} className="space-y-2">
          {!oneWord && (
            <p className="text-center text-lg font-semibold">
              {t('roll.symbolCount', {
                count: symbol.value,
                symbol: symbol.label,
              })}
            </p>
          )}
          <div className={stage ? 'mx-auto max-w-md rounded-lg bg-card' : ''}>
            {oneWord ? (
              <WordChance roll={roll} odds={symbol} />
            ) : (
              <OddsFigures
                roll={roll}
                odds={symbol}
                what={t('roll.symbolWhat', { symbol: symbol.label })}
              />
            )}
          </div>
          <RareCallout odds={symbol} />
        </div>
      ))}
    </div>
  );
}

/**
 * A big or mixed roll by kind of die: "22d100 = 1,183" over its dice, with how likely that subtotal or more was. Groups
 * of more than ten dice get small tiles, so 47 dice take a few lines instead of a screenful.
 */
function DiceGroups({
  roll,
  animate,
  stage,
}: {
  roll: RollRecord;
  animate: boolean;
  stage?: boolean;
}) {
  const { t, locale } = useI18n();
  const app = useAppState();
  const colourOf = (dieId: string) =>
    app.namedDice.find((die) => die.id === dieId)?.colour;
  return (
    <ul
      className={`divide-y divide-border rounded-lg border border-border ${stage ? 'bg-card' : ''}`}
      aria-label={t('roll.groups')}
      data-testid="dice-groups"
    >
      {diceGroups(roll).map((group, index) => {
        const notation = `${group.entry.negative ? '−' : ''}${group.entry.count}${dieNotation(group.entry.die)}`;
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
                    {/* "−1d4 = −3": a group taken away, with its minus sign. */}
                    {formatSum([group.subtotal], locale)}
                  </span>
                )}
              </p>
              {atLeast !== undefined && group.subtotal !== undefined && (
                <p
                  className="text-xs text-muted-foreground tabular"
                  data-testid="group-odds"
                >
                  {t('roll.groupAtLeast', {
                    value: formatSum([group.subtotal], locale),
                    percent: formatPercent(atLeast, locale),
                  })}
                </p>
              )}
            </div>
            {/* One tumble per group, not per die: forty-seven animated tiles cost a phone a frame or two. */}
            <div
              className={`flex flex-wrap ${small ? 'gap-1' : stage ? 'gap-3' : 'gap-2'} ${animate ? 'tumble' : ''}`}
              aria-hidden="true"
            >
              {group.dice.map((outcome, die) => (
                <DieTile
                  key={`${roll.id}-${index}-${die}`}
                  face={outcome.face}
                  negative={group.entry.negative}
                  colour={colourOf(outcome.dieId)}
                  small={small}
                  large={stage && !small}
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
  // "6, 7 + 1": the modifier after the faces, so the total adds up when read out; "15, −3" for a die taken away.
  const signs = poolSigns(roll.pool);
  const faces =
    roll.dice
      .map((die, index) => formatFace(die.face, signs[index] === -1))
      .join(', ') + formatModifierTerm(poolModifier(roll.pool), locale);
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

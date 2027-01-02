'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';

import { useNotationMessage } from '@/components/roll/PoolBuilder';
import { announcement } from '@/components/roll/RollResult';
import { diceCount, poolSigns } from '@/engine/dice';
import { sumDistribution } from '@/engine/distribution';
import { formatPool } from '@/engine/notation';
import { oneIn, rarity, rollOdds } from '@/engine/odds';
import { useI18n } from '@/i18n/useI18n';
import { formatFace, formatNumber, formatPercent } from '@/lib/format';
import { cheapToPreview } from '@/lib/paletteQuery';
import { useAppState } from '@/state/AppState';
import type { RollRecord } from '@/storage/schema';

import { chipButton, input, primaryButton, quietButton } from '../ui/classes';
import { MiniDistribution } from './MiniDistribution';
import { PowerIcon } from './PowerIcon';
import type { QuickRollRequest } from './usePowerTools';
import { Sheet } from './Sheet';
import { useRollNotation } from './useRollNotation';

const MAX_FACES_SHOWN = 40;

/** Roll from anywhere: the current dice or a favourite, rolled into the session without leaving the page. */
export function QuickRollSheet({
  request,
  onClose,
}: {
  request: (QuickRollRequest & { readonly nonce: number }) | undefined;
  onClose: () => void;
}) {
  const titleId = useId();
  return (
    <Sheet
      open={request !== undefined}
      onClose={onClose}
      variant="sheet"
      labelledBy={titleId}
      testId="quick-roll"
    >
      {request && (
        <QuickRollBody
          key={request.nonce}
          request={request}
          titleId={titleId}
          onClose={onClose}
        />
      )}
    </Sheet>
  );
}

function QuickRollBody({
  request,
  titleId,
  onClose,
}: {
  request: QuickRollRequest;
  titleId: string;
  onClose: () => void;
}) {
  const { t, locale, tCount } = useI18n();
  const app = useAppState();
  const rollNotation = useRollNotation();
  const message = useNotationMessage();
  const inputId = useId();
  const [notation, setNotation] = useState(
    request.notation ?? app.settings.lastPool,
  );
  const [record, setRecord] = useState<RollRecord>();
  const [rolling, setRolling] = useState(false);
  const parsed = app.parse(notation);
  const canRoll = parsed.ok && diceCount(parsed.pool) > 0;

  const roll = async () => {
    if (rolling) return;
    setRolling(true);
    try {
      const rolled = await rollNotation(notation);
      if (rolled) setRecord(rolled);
    } finally {
      setRolling(false);
    }
  };

  // "Quick roll 3d6 here" from the palette rolls as the sheet opens.
  const autoRolled = useRef(false);
  useEffect(() => {
    if (!request.roll || autoRolled.current) return;
    autoRolled.current = true;
    void rollNotation(notation).then((rolled) => rolled && setRecord(rolled));
  }, [request.roll, rollNotation, notation]);

  const choices = [
    { label: t('quickRoll.current'), notation: app.settings.lastPool },
    ...(app.settings.features.favourites
      ? app.savedPools.map((pool) => ({
          label: pool.name,
          notation: pool.notation,
        }))
      : []),
  ];

  return (
    <div className="flex max-h-[inherit] flex-col">
      <div className="flex items-center gap-2 border-b border-border px-5 pt-4 pb-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-fill text-accent-fill-foreground">
          <PowerIcon name="bolt" className="h-4.5 w-4.5" />
        </span>
        <h2 id={titleId} className="mr-auto text-base font-semibold">
          {t('quickRoll.title')}
        </h2>
        <button
          type="button"
          className={`${quietButton} -mr-2 px-3 text-muted-foreground hover:text-foreground`}
          onClick={onClose}
          aria-label={t('common.close')}
        >
          ✕
        </button>
      </div>

      <div className="space-y-4 overflow-y-auto px-5 py-4">
        <div
          className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
          role="group"
          aria-label={t('quickRoll.choices')}
        >
          {choices.map((choice, index) => (
            <button
              key={`${index}-${choice.notation}`}
              type="button"
              className={`${chipButton} shrink-0 gap-1.5`}
              aria-pressed={choice.notation === notation}
              onClick={() => setNotation(choice.notation)}
              data-testid="quick-roll-choice"
            >
              {choice.label}
              <span className="font-mono text-xs opacity-75">
                {choice.notation}
              </span>
            </button>
          ))}
        </div>

        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void roll();
          }}
        >
          <div className="min-w-0 flex-1">
            <label htmlFor={inputId} className="text-sm font-semibold">
              {t('builder.notation')}
            </label>
            <input
              id={inputId}
              className={`${input} mt-1 font-mono`}
              value={notation}
              onChange={(event) => setNotation(event.target.value)}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              aria-invalid={!parsed.ok}
              aria-describedby={`${inputId}-message`}
              data-testid="quick-roll-input"
            />
          </div>
          <button
            type="submit"
            className={`${primaryButton} min-w-28 rounded-xl`}
            disabled={!canRoll || rolling}
            data-testid="quick-roll-button"
          >
            <PowerIcon name="roll" className="h-5 w-5" />
            {record ? t('quickRoll.again') : t('roll.roll')}
          </button>
        </form>
        <p
          id={`${inputId}-message`}
          className={`-mt-2 text-sm ${parsed.ok ? 'text-muted-foreground' : 'text-danger'}`}
        >
          {parsed.ok
            ? tCount('builder.diceCount', diceCount(parsed.pool))
            : message(parsed.error)}
        </p>

        <div role="status" aria-live="polite" className="sr-only">
          {record ? announcement(record, t, locale) : ''}
        </div>
        {record && <QuickResult key={record.id} record={record} />}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/40 px-5 py-3 text-xs text-muted-foreground">
        <span>
          {app.session
            ? t('quickRoll.saved', { session: app.session.name })
            : t('quickRoll.savedNew')}
        </span>
        <Link
          href="/session/"
          className="font-semibold text-accent underline"
          onClick={onClose}
        >
          {t('quickRoll.openLog')}
        </Link>
      </div>
    </div>
  );
}

function QuickResult({ record }: { record: RollRecord }) {
  const { t, locale } = useI18n();
  const faces = record.dice.map((die) => die.face);
  const signs = poolSigns(record.pool);
  const odds = rollOdds(record.pool, faces);
  const shown = faces.slice(0, MAX_FACES_SHOWN);
  const sum = cheapToPreview(record.pool)
    ? sumDistribution(record.pool)
    : undefined;

  return (
    <div
      className="space-y-3 rounded-xl border border-border bg-background/60 p-4"
      data-testid="quick-roll-result"
    >
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs font-semibold text-muted-foreground">
            {formatPool(record.pool)}
          </p>
          {odds.kind === 'sum' ? (
            <p
              className="numeral origin-left text-6xl leading-none font-black tracking-tight tabular transition-[scale,opacity] duration-300 ease-out starting:scale-75 starting:opacity-0 motion-reduce:transition-none"
              data-testid="quick-roll-total"
            >
              {odds.total.value}
            </p>
          ) : (
            <p className="text-2xl font-bold" data-testid="quick-roll-total">
              {odds.symbols
                .map((symbol) =>
                  t('roll.symbolCount', {
                    count: symbol.value,
                    symbol: symbol.label,
                  }),
                )
                .join(' · ')}
            </p>
          )}
        </div>
        {odds.kind === 'sum' && (
          <p className="text-right text-sm text-muted-foreground">
            {t('quickRoll.oneIn', {
              n: formatNumber(oneIn(odds.total.exactly), locale),
            })}
          </p>
        )}
      </div>

      <ul className="flex flex-wrap gap-1" aria-label={t('quickRoll.faces')}>
        {shown.map((face, index) => (
          <li
            key={index}
            className="min-w-7 rounded-md border border-border bg-card px-1.5 py-0.5 text-center text-sm font-semibold tabular"
          >
            {formatFace(face, signs[index] === -1)}
          </li>
        ))}
        {faces.length > shown.length && (
          <li className="px-1.5 py-0.5 text-sm text-muted-foreground">
            {t('quickRoll.more', { count: faces.length - shown.length })}
          </li>
        )}
      </ul>

      {odds.kind === 'sum' && (
        <>
          {sum?.kind === 'sum' && (
            <MiniDistribution
              distribution={sum.distribution}
              highlighted={(value) => value === odds.total.value}
            />
          )}
          <dl className="grid grid-cols-3 divide-x divide-border rounded-lg border border-border text-center">
            {(['exactly', 'atLeast', 'atMost'] as const).map((kind) => (
              <div key={kind} className="px-2 py-2">
                <dt className="text-xs text-muted-foreground">
                  {t(`odds.${kind}`)}
                </dt>
                <dd
                  className="font-semibold tabular"
                  data-testid={`quick-roll-${kind}`}
                >
                  {formatPercent(odds.total[kind], locale)}
                </dd>
              </div>
            ))}
          </dl>
          {rarity(odds.total).rare && (
            <p className="rounded-lg border border-accent/50 bg-accent/10 px-3 py-2 text-sm font-semibold">
              {t(
                rarity(odds.total).direction === 'high'
                  ? 'roll.rareHigh'
                  : 'roll.rareLow',
                {
                  n: formatNumber(
                    oneIn(rarity(odds.total).probability),
                    locale,
                  ),
                },
              )}
            </p>
          )}
        </>
      )}
      {odds.kind === 'symbols' && (
        <dl className="grid grid-cols-2 gap-2 text-sm">
          {odds.symbols.map((symbol) => (
            <div key={symbol.label} className="flex justify-between gap-2">
              <dt>
                {t('roll.symbolCount', {
                  count: symbol.value,
                  symbol: symbol.label,
                })}
              </dt>
              <dd className="font-semibold tabular">
                {formatPercent(symbol.exactly, locale)}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

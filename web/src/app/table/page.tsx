'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { useClientValue } from '@/lib/useClientValue';

import { usePageShortcut } from '@/components/palette/PowerTools';
import { announcement } from '@/components/roll/RollResult';
import { primaryButton, secondaryButton } from '@/components/ui/classes';
import { InfoButton } from '@/components/ui/Info';
import { OddsExplanation } from '@/components/roll/explanations';
import { FeatureGate } from '@/components/settings/Features';
import { TurnClockStrip } from '@/components/timer/TurnClockStrip';
import { Switch } from '@/components/ui/Switch';
import { diceCount, poolModifier } from '@/engine/dice';
import { formatPool } from '@/engine/notation';
import { useShakeToRoll } from '@/feedback/useRollFeedback';
import { useReadAloud } from '@/feedback/useSpeech';
import { useI18n } from '@/i18n/useI18n';
import { formatModifierTerm, formatNumber, formatPercent } from '@/lib/format';
import { useWakeLock } from '@/lib/useWakeLock';
import { useAppState } from '@/state/AppState';
import { cachedRollOdds, diceGroups, showGrouped } from '@/state/rolls';
import { useRoller } from '@/state/useRoller';
import type { RollRecord } from '@/storage/schema';

/** The result as the table reads it: the big number (or symbol counts) and how likely it was. */
function TableResult({ roll }: { roll: RollRecord }) {
  const { t, locale } = useI18n();
  const app = useAppState();
  if (roll.hidden && !app.revealed.has(roll.id)) {
    return (
      <button
        type="button"
        className="text-4xl font-black"
        onClick={() => app.reveal(roll.id)}
        data-testid="table-hidden"
      >
        ? <span className="block text-lg">{t('roll.tapToReveal')}</span>
      </button>
    );
  }
  const odds = cachedRollOdds(roll);
  if (odds.kind === 'sum') {
    const groups = diceGroups(roll);
    return (
      <div className="text-center" data-figure>
        <div
          className="text-[min(40vw,14rem)] font-black leading-none tabular"
          data-testid="table-total"
        >
          {formatNumber(odds.total.value, locale)}
        </div>
        <div className="flex items-center justify-center gap-2 text-2xl font-semibold">
          {t('table.chance', {
            chance: formatPercent(odds.total.exactly, locale),
          })}
          <InfoButton
            title={t('odds.exactlyTitle', {
              what: t('roll.theTotal'),
              value: odds.total.value,
            })}
          >
            <OddsExplanation
              pool={roll.pool}
              odds={odds.total}
              kind="exactly"
              what={t('roll.theTotal')}
            />
          </InfoButton>
        </div>
        <div className="mt-1 text-lg text-muted-foreground">
          {[
            formatPool(roll.pool),
            // A big or mixed roll by its subtotals per kind of die; its single faces are on the Roll page.
            (showGrouped(roll.pool)
              ? groups
                  .map((group) => formatNumber(group.subtotal ?? 0, locale))
                  .join(' + ')
              : `[${roll.dice.map((d) => String(d.face)).join(', ')}]`) +
              // The modifier after the dice: "[6, 7] + 1".
              formatModifierTerm(poolModifier(roll.pool), locale),
          ].join(' · ')}
        </div>
      </div>
    );
  }
  return (
    <div className="text-center" data-figure>
      {odds.symbols.map((symbol) => (
        <div
          key={symbol.label}
          className="flex items-center justify-center gap-2 text-5xl font-black"
        >
          {symbol.value} × {symbol.label}
          <span className="text-xl font-semibold">
            ({formatPercent(symbol.exactly, locale)})
          </span>
          <InfoButton
            title={t('odds.exactlyTitle', {
              what: symbol.label,
              value: symbol.value,
            })}
          >
            <OddsExplanation
              pool={roll.pool}
              odds={symbol}
              kind="exactly"
              what={symbol.label}
            />
          </InfoButton>
        </div>
      ))}
    </div>
  );
}

export default function TablePage() {
  return (
    <FeatureGate feature="tableMode">
      <TableMode />
    </FeatureGate>
  );
}

/** One device in the middle of the table: big result, readable from both sides, screen kept on. */
function TableMode() {
  const { t, locale } = useI18n();
  const app = useAppState();
  const roller = useRoller();
  const [hiddenChosen, setHidden] = useState(false);
  const hidden = app.settings.features.hiddenRolls && hiddenChosen;
  const [message, setMessage] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const canFullscreen = useClientValue(() => document.fullscreenEnabled, false);
  useWakeLock(true);
  const last = app.lastRoll;
  const canRoll = roller.parsed.ok && diceCount(roller.parsed.pool) > 0;
  const readAloud = useReadAloud();
  const roll = async () => {
    readAloud.stop();
    const record = await roller.roll(hidden);
    if (!record) return;
    setMessage(announcement(record, t, locale));
    readAloud.speak(record);
  };
  useShakeToRoll(app.settings.shake && canRoll, () => void roll());
  // Space, Enter or R rolls here too, H covers the next roll (lib/shortcuts.ts).
  usePageShortcut('roll', () => void roll(), canRoll);
  usePageShortcut(
    'toggleHidden',
    () => setHidden(!hidden),
    app.settings.features.hiddenRolls,
  );

  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else
      void document.documentElement
        .requestFullscreen?.()
        .catch(() => undefined);
  };

  return (
    <div
      className="flex min-h-dvh flex-col bg-background p-4"
      data-testid="table-mode"
    >
      <h1 className="sr-only">{t('table.title')}</h1>
      {/* The upside-down copy: whoever sits across the table reads the same result. */}
      <div
        className="flex flex-1 rotate-180 items-center justify-center"
        aria-hidden="true"
        // The copy for the far side of the table: seen, never focused or read out twice.
        inert
        data-testid="table-mirror"
      >
        {last && <TableResult roll={last} />}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 border-y border-border py-3">
        <button
          type="button"
          className={`${primaryButton} min-h-14 px-8 text-xl`}
          onClick={() => void roll()}
          disabled={!canRoll}
          data-testid="table-roll"
        >
          {t('roll.roll')}{' '}
          {roller.parsed.ok ? formatPool(roller.parsed.pool) : ''}
        </button>
        {app.settings.features.hiddenRolls && (
          <div className="rounded-lg border border-border px-3">
            <Switch
              label={t('roll.hidden')}
              checked={hidden}
              onChange={setHidden}
            />
          </div>
        )}
        {canFullscreen && (
          <button
            type="button"
            className={secondaryButton}
            onClick={toggleFullscreen}
          >
            {fullscreen ? t('table.exitFullscreen') : t('table.fullscreen')}
          </button>
        )}
        <Link href="/" className={secondaryButton} data-testid="table-exit">
          {t('table.exit')}
        </Link>
        {/* The turn clock of the evening, on the same device in the middle of the table. */}
        {app.settings.features.turnTimer && <TurnClockStrip />}
      </div>
      <div className="flex flex-1 items-center justify-center">
        {last ? (
          <TableResult roll={last} />
        ) : (
          <p className="text-2xl text-muted-foreground">{t('table.empty')}</p>
        )}
      </div>
      <div aria-live="polite" className="sr-only">
        {message}
      </div>
    </div>
  );
}

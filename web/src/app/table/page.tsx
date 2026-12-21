'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { useClientValue } from '@/lib/useClientValue';

import { usePageShortcut } from '@/components/palette/usePowerTools';
import { announcement } from '@/components/roll/RollResult';
import { canThrow, useDiceThrow } from '@/components/roll3d/DiceThrow';
import { primaryButton, secondaryButton } from '@/components/ui/classes';
import { InfoButton } from '@/components/ui/Info';
import { OddsExplanation } from '@/components/roll/explanations';
import { FeatureGate } from '@/components/settings/Features';
import { TurnClockStrip } from '@/components/timer/TurnClockStrip';
import { Switch } from '@/components/ui/Switch';
import { diceCount, poolModifier, poolSigns } from '@/engine/dice';
import { formatPool } from '@/engine/notation';
import { rollFeedback, useShakeToRoll } from '@/feedback/useRollFeedback';
import { useReadAloud } from '@/feedback/useSpeech';
import { useI18n } from '@/i18n/useI18n';
import {
  formatFace,
  formatModifierTerm,
  formatNumber,
  formatPercent,
  formatSum,
} from '@/lib/format';
import { useWakeLock } from '@/lib/useWakeLock';
import { useAppState } from '@/state/AppState';
import { cachedRollOdds, diceGroups, showGrouped } from '@/state/rolls';
import { rollCue, useRoller } from '@/state/useRoller';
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
    const signs = poolSigns(roll.pool);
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
              ? formatSum(
                  groups.map((group) => group.subtotal ?? 0),
                  locale,
                )
              : `[${roll.dice.map((d, index) => formatFace(d.face, signs[index] === -1)).join(', ')}]`) +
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
  // 3D dice at the table, where they can be thrown at all (Settings → Dice, motion, WebGL) and the table wants them.
  const dice = useDiceThrow();
  const canThrowHere = useClientValue(() => canThrow(app.settings), false);
  const roll = async () => {
    readAloud.stop();
    // As on the Roll page: the numbers are held back from the press on, so they never show before the dice fly.
    const thrown =
      app.settings.tableDice3d &&
      roller.parsed.ok &&
      dice.willThrow(roller.parsed.pool);
    if (thrown) dice.hold();
    let record: RollRecord | undefined;
    try {
      record = await roller.roll(hidden, { feedback: !thrown });
    } finally {
      if (!record && thrown) dice.release();
    }
    if (!record) return;
    setMessage(announcement(record, t, locale));
    const landed = () => readAloud.speak(record);
    if (!thrown) landed();
    else if (!dice.start(record, landed)) {
      rollFeedback(app.settings, diceCount(record.pool), rollCue(record));
      landed();
    }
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

  // While the dice are out, the table steps aside: the skin's backdrop shows, dimmed by the veil, behind the dice.
  const backdrop = dice.shown;
  const aside = `transition-opacity duration-150 ease-out ${backdrop ? 'opacity-0' : ''}`;

  return (
    <div
      className={`flex min-h-dvh flex-col p-4 transition-colors duration-150 ease-out ${backdrop ? 'bg-transparent' : 'bg-background'}`}
      data-testid="table-mode"
      data-backdrop={backdrop || undefined}
    >
      <h1 className="sr-only">{t('table.title')}</h1>
      {/* The upside-down copy: whoever sits across the table reads the same result. */}
      <div
        className={`flex flex-1 rotate-180 items-center justify-center ${aside}`}
        aria-hidden="true"
        // The copy for the far side of the table: seen, never focused or read out twice.
        inert
        data-testid="table-mirror"
      >
        {last && (
          <div className={dice.resultClass}>
            <TableResult roll={last} />
          </div>
        )}
      </div>
      <div
        className={`flex flex-wrap items-center justify-center gap-2 border-y border-border py-3 ${aside}`}
      >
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
        {canThrowHere && (
          <div className="rounded-lg border border-border px-3">
            <Switch
              label={t('table.dice3d')}
              checked={app.settings.tableDice3d}
              onChange={(tableDice3d) => app.updateSettings({ tableDice3d })}
              testId="table-dice3d"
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
      <div className={`flex flex-1 items-center justify-center ${aside}`}>
        {last ? (
          <div className={dice.resultClass}>
            <TableResult roll={last} />
          </div>
        ) : (
          <p className="text-2xl text-muted-foreground">{t('table.empty')}</p>
        )}
      </div>
      <div aria-live="polite" className="sr-only">
        {message}
      </div>
      {dice.overlay(() => void roll())}
    </div>
  );
}

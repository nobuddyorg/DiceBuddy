'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { cameraRoll } from '@/camera/roll';
import { CameraReader } from '@/components/camera/CameraReader';
import { RareCelebration } from '@/components/fx/RareCelebration';
import { CopyLinkButton } from '@/components/palette/CopyLinkButton';
import { usePageShortcut } from '@/components/palette/usePowerTools';
import { CollectionPick } from '@/components/roll/CollectionPick';
import { FallacyHint } from '@/components/roll/FallacyHint';
import { GameMasterButton } from '@/components/roll/GameMaster';
import { ManualEntry } from '@/components/roll/ManualEntry';
import { Favourites, PoolBuilder } from '@/components/roll/PoolBuilder';
import { RollDock } from '@/components/roll/wide/RollDock';
import { SessionSummary } from '@/components/roll/wide/SessionSummary';
import { canThrow, useDiceThrow } from '@/components/roll3d/DiceThrow';
import { useRollClip } from '@/components/roll3d/RollClip';
import { useTrayTilt } from '@/components/roll3d/useTrayTilt';
import { announcement, RollResult } from '@/components/roll/RollResult';
import { RandomSourceExplanation } from '@/components/roll/explanations';
import { SaveSetHint } from '@/components/roll/SaveSetHint';
import { PlayerTurn } from '@/components/session/PlayerTurn';
import { Icon } from '@/components/shell/Icon';
import { useWideLayout } from '@/components/shell/widePages';
import { SmartDicePanel } from '@/components/smartdice/SmartDice';
import { Card } from '@/components/ui/Card';
import { SkeletonCard } from '@/components/ui/Skeleton';
import { panel, primaryButton, secondaryButton } from '@/components/ui/classes';
import { InfoButton } from '@/components/ui/Info';
import { Switch } from '@/components/ui/Switch';
import { diceCount } from '@/engine/dice';
import { formatPool } from '@/engine/notation';
import { rollFeedback, useShakeToRoll } from '@/feedback/useRollFeedback';
import { useReadAloud } from '@/feedback/useSpeech';
import { useI18n } from '@/i18n/useI18n';
import { revealDelta } from '@/lib/reveal';
import { reducedMotionNow } from '@/lib/useMotion';
import { toasts } from '@/lib/toasts';
import { useAppState } from '@/state/AppState';
import { rollCue, useRoller } from '@/state/useRoller';
import type { RollRecord } from '@/storage/schema';

export default function RollPage() {
  const { t, locale } = useI18n();
  const app = useAppState();
  const roller = useRoller();
  const features = app.settings.features;
  const [hiddenChosen, setHidden] = useState(false);
  const [manualChosen, setManual] = useState(false);
  // A switch whose extra is turned off counts as off, so nothing stays hidden or waits for real dice unseen.
  const hidden = features.hiddenRolls && hiddenChosen;
  const manual = features.manualEntry && manualChosen;
  const [message, setMessage] = useState('');
  const last = app.lastRoll;
  const canRoll = roller.parsed.ok && diceCount(roller.parsed.pool) > 0;
  const wide = useWideLayout();

  // The 3D dice show the roll after it is decided; when they are thrown they also bring the clatter, as they land.
  // Roll clips: a clip of the next throw when armed, the tray tilted as the phone is held when switched on.
  const clips = useRollClip();
  const tilt = useTrayTilt(
    features.rollClips && app.settings.trayTilt && canThrow(app.settings),
  );
  const dice = useDiceThrow(tilt);
  // Read aloud once the dice have landed (Settings → Feedback); the live region below is left as it is, see ReadAloudSettings.
  const readAloud = useReadAloud();
  const roll = async () => {
    readAloud.stop();
    const thrown = roller.parsed.ok && dice.willThrow(roller.parsed.pool);
    if (thrown) dice.hold();
    let record: RollRecord | undefined;
    try {
      record = await roller.roll(hidden, { feedback: !thrown });
    } finally {
      // Nothing rolled, or the roll failed: nothing to throw, and the numbers are not held back.
      if (!record && thrown) dice.release();
    }
    if (record) {
      setMessage(announcement(record, t, locale));
      const landed = () => readAloud.speak(record);
      const clip = thrown ? clips.begin(record) : undefined;
      if (!thrown) landed();
      // Should the throw not start after all, the roll still gets its clatter, and is read at once (and there is nothing
      // to record).
      else if (!dice.start(record, landed, clip)) {
        clip?.cancel();
        rollFeedback(app.settings, diceCount(record.pool), rollCue(record));
        landed();
      }
    }
  };
  useShakeToRoll(app.settings.shake && !manual && canRoll, () => void roll());
  // Keyboard: Space, Enter or R rolls, H and M flip the two switches (lib/shortcuts.ts).
  usePageShortcut('roll', () => void roll(), canRoll && !manual);
  usePageShortcut(
    'toggleHidden',
    () => {
      setHidden(!hidden);
      toasts.show(t(hidden ? 'shortcuts.hiddenOff' : 'shortcuts.hiddenOn'));
    },
    features.hiddenRolls,
  );
  usePageShortcut(
    'toggleManual',
    () => {
      setManual(!manual);
      toasts.show(t(manual ? 'shortcuts.manualOff' : 'shortcuts.manualOn'));
    },
    features.manualEntry,
  );

  // A new result comes into view: on a phone the dice above the Roll button push it below the fold, and a tap that
  // seems to change nothing is no answer. It scrolls only as far as the button stays on screen, for the next roll, and
  // waits for 3D dice to land, as the card waits under them.
  const controlsRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  // On a wide screen the 3D dice land in the tray, above its dock.
  const stageRef = useRef<HTMLDivElement>(null);
  const revealed = useRef<string | undefined>(undefined);
  useEffect(() => {
    const id = roller.latestId;
    const result = resultRef.current;
    const controls = controlsRef.current;
    if (!id || revealed.current === id || dice.hidesResult) return;
    if (!result || !controls || last?.id !== id) return;
    revealed.current = id;
    const padding = getComputedStyle(document.documentElement);
    const top = parseFloat(padding.scrollPaddingTop) || 0;
    const bottom = parseFloat(padding.scrollPaddingBottom) || 0;
    const delta = revealDelta(
      result.getBoundingClientRect(),
      controls.getBoundingClientRect(),
      { top, bottom: window.innerHeight - bottom },
    );
    if (delta !== 0)
      window.scrollBy({
        top: delta,
        behavior: reducedMotionNow() ? 'instant' : 'smooth',
      });
  }, [roller.latestId, dice.hidesResult, last?.id]);

  // Clear the announcement when the language changes mid-visit, so the live region never speaks the old language.
  const [messageLocale, setMessageLocale] = useState(locale);
  if (messageLocale !== locale) {
    setMessageLocale(locale);
    setMessage('');
  }

  const setPool = (notation: string) =>
    app.updateSettings({ lastPool: notation });
  const poolActions = (canRoll || features.gameMaster) && (
    // Wide enough a gap for the link button's pull to the card's edge (-mr-2) not to reach the next button.
    <div className="flex items-center gap-3">
      {canRoll && (
        <CopyLinkButton dice={app.settings.lastPool} compact={wide} />
      )}
      {features.gameMaster && (
        <GameMasterButton
          pool={canRoll && roller.parsed.ok ? roller.parsed.pool : undefined}
        />
      )}
    </div>
  );
  const saveSetHint = (
    <SaveSetHint pool={roller.parsed.ok ? roller.parsed.pool : undefined} />
  );
  const manualCard = manual && roller.parsed.ok && canRoll && (
    <Card title={t('manual.title')}>
      {features.diceWorkshop && (
        <CollectionPick notation={app.settings.lastPool} onPick={setPool} />
      )}
      <ManualEntry
        key={app.settings.lastPool}
        pool={roller.parsed.pool}
        onSave={(results) =>
          void roller.saveManual(results, hidden).then((record) => {
            if (!record) return;
            setMessage(announcement(record, t, locale));
            readAloud.speak(record);
          })
        }
      />
    </Card>
  );
  const switches = (features.hiddenRolls || features.manualEntry) && (
    <div className={`${panel} divide-y divide-border`}>
      {features.hiddenRolls && (
        <Switch
          label={t('roll.hidden')}
          description={t('roll.hiddenHelp')}
          checked={hidden}
          onChange={setHidden}
          testId="hidden-switch"
        />
      )}
      {features.manualEntry && (
        <Switch
          label={t('manual.switch')}
          description={t('manual.switchHelp')}
          checked={manual}
          onChange={setManual}
          testId="manual-switch"
        />
      )}
    </div>
  );
  const tableLink = features.tableMode && (
    <Link
      href="/table/"
      className={secondaryButton}
      data-testid="table-mode-link"
    >
      {t('table.open')}
    </Link>
  );
  const source = last && (
    <div
      className="flex items-center gap-2 text-xs text-muted-foreground"
      data-figure
    >
      {last.source === 'manual'
        ? t(
            last.via === 'bluetooth'
              ? 'roll.sourceBluetooth'
              : last.via === 'camera'
                ? 'roll.sourceCamera'
                : 'roll.sourceManual',
          )
        : t('roll.source', { source: app.random.name })}
      <InfoButton title={t('roll.sourceTitle')}>
        <RandomSourceExplanation sourceName={app.random.name} />
      </InfoButton>
    </div>
  );
  const announcer = (
    <div aria-live="polite" className="sr-only" data-testid="roll-announcement">
      {message}
    </div>
  );
  const celebration = (
    // Once the 3D dice give way: under them it would play unseen.
    <RareCelebration
      roll={last}
      active={last?.id === roller.latestId && !dice.shown}
    />
  );
  const empty = !last && app.ready && (
    <p className="text-center text-muted-foreground" data-testid="roll-empty">
      {t('roll.empty')}
    </p>
  );
  // A first visit shows the core only; one quiet pointer to the rest, until rolling has begun or an extra is on.
  const extrasHint = !last &&
    app.ready &&
    !Object.values(features).some((on) => on) && (
      <div
        className="flex flex-col items-center gap-2 text-center text-sm text-muted-foreground"
        data-testid="roll-extras-hint"
      >
        <p>{t('roll.extrasHint')}</p>
        <Link href="/settings/#features" className={secondaryButton}>
          {t('roll.extrasLink')}
        </Link>
      </div>
    );
  const otherWays = (
    <>
      {features.smartDice && <SmartDicePanel />}
      {features.cameraReader && (
        <Card title={t('camera.title')} testId="camera-card">
          <CameraReader
            saveLabel={t('camera.saveRoll')}
            onSave={(values) =>
              void app
                .addRoll({
                  ...cameraRoll(values),
                  source: 'manual',
                  via: 'camera',
                  hidden,
                })
                .then((record) => setMessage(announcement(record, t, locale)))
            }
          />
        </Card>
      )}
    </>
  );

  // A wide screen: the dice land in a tray with the total and its odds along the top, and a dock at its foot to pick
  // the dice and roll; the session runs down the side. Everything the phone's column offers is here, arranged for it.
  // The title spans the page, as on Session and the Calculator, so the tray and the side start level below it.
  if (wide)
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-bold tracking-tight">{t('roll.title')}</h1>
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-5">
            <section
              aria-label={t('roll.result')}
              className="roll-tray relative flex min-h-[36rem] flex-col gap-6 rounded-[calc(var(--radius-card)*1.5)] border border-border bg-muted p-6 sm:p-8"
              data-testid="roll-tray"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-3 rounded-[var(--radius-card)] border border-dashed border-control-border opacity-40"
              />
              {dice.overlay(() => void roll(), stageRef)}
              <div
                className="relative flex flex-1 flex-col justify-center"
                ref={stageRef}
              >
                {last && (
                  <div
                    className={`${dice.resultClass} space-y-5`}
                    ref={resultRef}
                    data-testid="result-card"
                  >
                    <RollResult
                      roll={last}
                      revealed={app.revealed.has(last.id)}
                      onReveal={() => app.reveal(last.id)}
                      animate={last.id === roller.latestId}
                      stage
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      {source}
                      {tableLink}
                    </div>
                  </div>
                )}
                {!app.ready && (
                  <SkeletonCard lines={3} testId="result-skeleton" />
                )}
                {empty && (
                  <div className="space-y-6">
                    <Icon
                      name="roll"
                      className="mx-auto h-16 w-16 text-muted-foreground opacity-50"
                    />
                    {empty}
                    {extrasHint}
                  </div>
                )}
              </div>
              <div className="relative space-y-4" ref={controlsRef}>
                <RollDock
                  notation={app.settings.lastPool}
                  onChange={setPool}
                  actions={poolActions}
                  below={saveSetHint}
                  onRoll={() => void roll()}
                  canRoll={canRoll}
                  showRoll={!manualCard}
                />
                {manualCard}
              </div>
            </section>
            {announcer}
            {clips.panel}
            {otherWays}
            <FallacyHint />
          </div>
          <aside
            // Beside the tray it stays in view under the header as the page scrolls, and scrolls on its own when taller.
            className="space-y-4 xl:sticky xl:top-[4.5rem] xl:-mx-1 xl:max-h-[calc(100dvh-5.5rem)] xl:overflow-y-auto xl:px-1 xl:pb-1"
            aria-label={t('roll.thisSession')}
          >
            {features.players && <PlayerTurn />}
            {switches}
            {features.favourites && (
              <div className={panel}>
                <Favourites
                  notation={
                    roller.parsed.ok
                      ? formatPool(roller.parsed.pool)
                      : undefined
                  }
                  onPick={setPool}
                />
              </div>
            )}
            <SessionSummary />
          </aside>
          {celebration}
        </div>
      </div>
    );

  return (
    <div className="space-y-4">
      <h1 className="sr-only">{t('roll.title')}</h1>
      <Card title={t('roll.yourDice')} testId="pool-card" actions={poolActions}>
        <PoolBuilder
          notation={app.settings.lastPool}
          onChange={setPool}
          showFavourites={features.favourites}
        />
        {saveSetHint}
      </Card>

      {features.players && <PlayerTurn />}

      {clips.panel}

      <div className="space-y-2" ref={controlsRef}>
        {manualCard || (
          <button
            type="button"
            className={`${primaryButton} roll-button min-h-16 w-full rounded-xl text-xl tracking-tight`}
            onClick={() => void roll()}
            disabled={!canRoll}
            data-testid="roll-button"
          >
            <Icon name="roll" className="h-6 w-6" />
            {t('roll.roll')}
          </button>
        )}
        {switches}
      </div>

      {/* The result right under the button that made it; the other ways in (smart dice, the camera) follow. */}
      {announcer}

      {dice.overlay(() => void roll())}
      {last && (
        <div className={dice.resultClass} ref={resultRef}>
          <Card
            title={t('roll.result')}
            actions={tableLink}
            testId="result-card"
          >
            <RollResult
              roll={last}
              revealed={app.revealed.has(last.id)}
              onReveal={() => app.reveal(last.id)}
              animate={last.id === roller.latestId}
            />
            <div className="mt-4">{source}</div>
          </Card>
        </div>
      )}
      {celebration}
      {!app.ready && <SkeletonCard lines={3} testId="result-skeleton" />}
      {empty}
      {extrasHint}

      {otherWays}

      <FallacyHint />
    </div>
  );
}

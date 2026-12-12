'use client';

import { useEffect, useRef, useState } from 'react';

import { Segmented } from '@/components/ui/Segmented';
import { secondaryButton } from '@/components/ui/classes';
import { Switch } from '@/components/ui/Switch';
import { standardDie, type Die } from '@/engine/dice';
import { useI18n } from '@/i18n/useI18n';
import { useClientValue } from '@/lib/useClientValue';
import { useReducedMotion } from '@/lib/useMotion';
import { useTheme } from '@/appearance/useTheme';
import { skinFeedback } from '@/appearance/worldSkins';
import { useAppState } from '@/state/AppState';
import { skinName } from '@/components/skins/names';
import { DICE_SKINS, DICE_TABLES, type DiceSkin } from '@/storage/schema';

import { loadStage, stageFor } from './DiceThrow';
import { planThrow } from './plan';
import { skinLook } from './skins';
import type { Look } from './stage';
import { diceContext } from './support';
import { requestTilt, tiltSupported } from './useTrayTilt';

const PREVIEW_DICE: Die[] = [4, 6, 8, 12, 20].map(standardDie);
const PREVIEW_FACES = [4, 5, 8, 11, 20];

/** The preview's dice: at rest showing pleasant values, or thrown afresh. */
function previewPlan(thrown: boolean) {
  const pool = { entries: PREVIEW_DICE.map((die) => ({ die, count: 1 })) };
  const faces = PREVIEW_DICE.map((die, index) =>
    thrown
      ? Math.floor(Math.random() * die.faces.length) + 1
      : PREVIEW_FACES[index],
  );
  return planThrow(
    pool,
    PREVIEW_DICE.map((die, index) => ({
      dieId: die.id,
      faceIndex: faces[index] - 1,
      face: faces[index],
    })),
  )!;
}

/** The skin's colours as a small swatch: body, ink dot. */
function Swatch({ skin, theme }: { skin: DiceSkin; theme: Look['theme'] }) {
  const look = skinLook(skin, theme);
  const background =
    look.finish === 'metal'
      ? `repeating-linear-gradient(0deg, ${look.body} 0 1px, #d9dce1 1px 2px)`
      : look.finish === 'glass'
        ? `linear-gradient(135deg, ${look.body}, rgb(255 255 255 / 0.25))`
        : look.body;
  return (
    <span
      aria-hidden="true"
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-control-border text-[0.625rem] font-bold"
      style={{ background, color: look.ink }}
    >
      6
    </span>
  );
}

/**
 * The 3D dice settings: on or off, the skin, the surface and a live preview of both. While a world skin is on, its own
 * dice and table are thrown and previewed; the visitor's choices wait, untouched, for the skin to go.
 */
export function DiceSettings() {
  const { t } = useI18n();
  const app = useAppState();
  const settings = app.settings;
  const reducedMotion = useReducedMotion();
  const { resolved } = useTheme();
  const supported = useClientValue(() => diceContext() !== null, true);
  const world = settings.appearance.skin;
  const { diceSkin, diceTable } = skinFeedback(settings);
  const look: Look = { skin: diceSkin, table: diceTable, theme: resolved };

  return (
    <>
      <Switch
        label={t('settings.dice3d')}
        description={
          reducedMotion
            ? t('settings.dice3dReduced')
            : supported
              ? t('settings.dice3dHelp')
              : t('settings.dice3dUnsupported')
        }
        checked={settings.dice3d}
        onChange={(dice3d) => app.updateSettings({ dice3d })}
        testId="setting-dice3d"
      />
      {/* The look only matters where dice are thrown: not under reduced motion, nor without WebGL. */}
      {settings.dice3d && supported && !reducedMotion && (
        <div className="space-y-3 pb-3" data-testid="dice3d-options">
          <Switch
            label={t('settings.diceUntilTap')}
            description={t('settings.diceUntilTapHelp')}
            checked={settings.diceUntilTap}
            onChange={(diceUntilTap) => app.updateSettings({ diceUntilTap })}
            testId="setting-dice-until-tap"
          />
          {world !== 'none' && (
            <>
              <p
                className="text-sm text-muted-foreground"
                data-testid="dice-set-by-skin"
              >
                {t('settings.skinSetsDice', {
                  skin: skinName(t, world),
                })}
              </p>
              <Switch
                label={t('settings.skinTable')}
                description={t('settings.skinTableHelp')}
                checked={settings.skinTable}
                onChange={(skinTable) => app.updateSettings({ skinTable })}
                testId="setting-skin-table"
              />
            </>
          )}
          {world === 'none' && (
            <fieldset>
              <legend className="mb-1.5 text-sm font-semibold">
                {t('settings.diceSkin')}
              </legend>
              <div
                className="grid grid-cols-2 gap-1.5 sm:grid-cols-3"
                data-testid="setting-dice-skin"
              >
                {DICE_SKINS.map((skin) => (
                  <label
                    key={skin}
                    className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-border px-2.5 py-1.5 text-sm font-semibold transition-colors hover:border-control-border has-[:checked]:border-accent has-[:checked]:bg-accent/10 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent"
                  >
                    <input
                      type="radio"
                      className="sr-only"
                      name="dice-skin"
                      value={skin}
                      checked={settings.diceSkin === skin}
                      onChange={() => app.updateSettings({ diceSkin: skin })}
                    />
                    <Swatch skin={skin} theme={resolved} />
                    <span className="min-w-0">
                      <span className="block">{t(`diceSkin.${skin}`)}</span>
                      {skin === 'auto' && (
                        <span className="block text-xs font-normal text-muted-foreground">
                          {t('diceSkin.autoHelp')}
                        </span>
                      )}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {world === 'none' && (
            <div>
              <p className="mb-1.5 text-sm font-semibold" aria-hidden="true">
                {t('settings.diceTable')}
              </p>
              <Segmented
                label={t('settings.diceTable')}
                options={DICE_TABLES.map((value) => ({
                  value,
                  label: t(`diceTable.${value}`),
                }))}
                value={settings.diceTable}
                onChange={(diceTable) => app.updateSettings({ diceTable })}
                testId="setting-dice-table"
              />
            </div>
          )}
          <DicePreview look={look} />
          {settings.features.rollClips && <TiltSetting />}
        </div>
      )}
    </>
  );
}

/** Roll clips' tilt-the-tray: off until switched on, which asks for the motion sensors where the browser wants that. */
function TiltSetting() {
  const { t } = useI18n();
  const app = useAppState();
  const supported = useClientValue(tiltSupported, false);
  const [denied, setDenied] = useState(false);
  if (!supported) return null;
  const apply = (on: boolean, allowed: boolean) => {
    setDenied(!allowed);
    if (allowed) app.updateSettings({ trayTilt: on });
  };
  const change = (on: boolean) => {
    if (!on) return apply(false, true);
    // Asked from the tap itself: iOS allows the question only there.
    const allowed = requestTilt();
    if (typeof allowed === 'boolean') apply(true, allowed);
    else void allowed.then((answer) => apply(true, answer));
  };
  return (
    <div>
      <Switch
        label={t('clips.tilt')}
        description={t('clips.tiltHelp')}
        checked={app.settings.trayTilt}
        onChange={change}
        testId="setting-tray-tilt"
      />
      <p role="status" className="text-sm text-danger empty:hidden">
        {denied ? t('clips.tiltDenied') : ''}
      </p>
    </div>
  );
}

/** The dice in the chosen look, drawn once whenever the look changes; a throw on request. */
function DicePreview({ look }: { look: Look }) {
  const { t } = useI18n();
  const host = useRef<HTMLDivElement>(null);
  const { skin, table, theme } = look;

  useEffect(() => {
    const element = host.current!;
    let cancelled = false;
    void stageFor({ skin, table, theme })
      .then((stage) => {
        if (!cancelled)
          stage.showDice(element, previewPlan(false), { skin, table, theme });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      void loadStage().then((stage) => stage.releaseDice(element));
    };
  }, [skin, table, theme]);

  const throwPreview = () => {
    const element = host.current!;
    void stageFor({ skin, table, theme }).then((stage) =>
      stage.throwDice(element, previewPlan(true), { skin, table, theme }),
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">{t('settings.dicePreview')}</p>
        <button
          type="button"
          className={secondaryButton}
          onClick={throwPreview}
          data-testid="dice-preview-throw"
        >
          {t('settings.dicePreviewRoll')}
        </button>
      </div>
      <div
        ref={host}
        aria-hidden="true"
        className="aspect-[16/9] w-full overflow-hidden rounded-lg border border-border bg-background"
        data-testid="dice-preview"
      />
    </div>
  );
}

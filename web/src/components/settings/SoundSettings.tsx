'use client';

import { useId } from 'react';

import { Switch } from '@/components/ui/Switch';
import { secondaryButton } from '@/components/ui/classes';
import { SOUND_PACK_IDS } from '@/feedback/packs';
import { hapticsSupported, soundEngine } from '@/feedback/sound';
import { configureSound } from '@/feedback/useRollFeedback';
import { useI18n } from '@/i18n/useI18n';
import { useClientValue, useMediaQuery } from '@/lib/useClientValue';
import { skinFeedback } from '@/appearance/worldSkins';
import { useAppState } from '@/state/AppState';
import { skinName } from '@/components/skins/names';

/**
 * Sound on or off; with it on, the pack (with a preview), the volume and the result cues. Then haptics. While a world
 * skin is on, its own pack plays and the visitor's choice waits for the skin to go.
 */
export function SoundSettings() {
  const { t, locale } = useI18n();
  const app = useAppState();
  const settings = app.settings;
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const canVibrate = useClientValue(hapticsSupported, true);
  const volumeId = useId();
  const volume = new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(settings.soundVolume);

  const world = settings.appearance.skin;
  const preview = () => {
    configureSound(settings);
    // From the tap itself: the one moment a browser lets the audio start.
    soundEngine().playRoll(3, skinFeedback(settings).soundPack);
  };

  return (
    <>
      <Switch
        label={t('settings.sound')}
        description={t('settings.soundHelp')}
        checked={settings.sound}
        onChange={(sound) => app.updateSettings({ sound })}
        testId="setting-sound"
      />
      {settings.sound && (
        <div className="space-y-4 border-l-2 border-border py-2 pl-4">
          {world !== 'none' && (
            <p
              className="text-sm text-muted-foreground"
              data-testid="sound-set-by-skin"
            >
              {t('settings.skinSetsSound', {
                skin: skinName(t, world),
              })}
            </p>
          )}
          {world === 'none' && (
            <fieldset data-testid="setting-sound-pack">
              <legend className="mb-2 text-sm font-semibold">
                {t('settings.soundPack')}
              </legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {SOUND_PACK_IDS.map((pack) => (
                  <label
                    key={pack}
                    className="grid min-h-11 cursor-pointer grid-cols-[auto_1fr] items-start gap-x-3 rounded-lg border border-control-border px-3 py-2 transition-colors hover:bg-muted has-[:checked]:border-accent has-[:checked]:bg-accent/10 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent"
                  >
                    <input
                      type="radio"
                      name="sound-pack"
                      value={pack}
                      className="row-span-2 mt-1 accent-accent"
                      checked={settings.soundPack === pack}
                      onChange={() => app.updateSettings({ soundPack: pack })}
                      data-testid={`sound-pack-${pack}`}
                    />
                    <span className="text-sm font-semibold">
                      {t(`settings.soundPacks.${pack}`)}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {t(`settings.soundPackHelp.${pack}`)}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <button
            type="button"
            className={secondaryButton}
            onClick={preview}
            data-testid="sound-preview"
          >
            <span aria-hidden="true">▶</span>
            {t('settings.soundPreview')}
          </button>
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor={volumeId} className="text-sm font-semibold">
                {t('settings.soundVolume')}
              </label>
              <output
                htmlFor={volumeId}
                className="text-sm tabular text-muted-foreground"
              >
                {volume}
              </output>
            </div>
            <input
              id={volumeId}
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(settings.soundVolume * 100)}
              aria-valuetext={volume}
              onChange={(event) =>
                app.updateSettings({
                  soundVolume: Number(event.target.value) / 100,
                })
              }
              className="mt-1 h-11 w-full cursor-pointer accent-accent"
              data-testid="setting-sound-volume"
            />
          </div>
          <Switch
            label={t('settings.resultCues')}
            description={t('settings.resultCuesHelp')}
            checked={settings.resultCues}
            onChange={(resultCues) => app.updateSettings({ resultCues })}
            testId="setting-result-cues"
          />
        </div>
      )}
      <Switch
        label={t('settings.vibration')}
        description={
          reducedMotion
            ? t('settings.vibrationReduced')
            : canVibrate
              ? t('settings.vibrationHelp')
              : t('settings.vibrationUnsupported')
        }
        checked={settings.vibration}
        onChange={(vibration) => app.updateSettings({ vibration })}
        testId="setting-vibration"
      />
    </>
  );
}

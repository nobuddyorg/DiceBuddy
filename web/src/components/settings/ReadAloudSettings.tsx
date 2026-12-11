'use client';

import { useId } from 'react';

import { Switch } from '@/components/ui/Switch';
import { input, secondaryButton } from '@/components/ui/classes';
import {
  localVoices,
  MAX_RATE,
  MAX_SPOKEN_DICE,
  MIN_RATE,
  pickVoice,
  PREVIEW_ROLL,
  rollPhrase,
} from '@/feedback/speech';
import { say, speechSupported, useVoices } from '@/feedback/useSpeech';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber } from '@/lib/format';
import { useClientValue } from '@/lib/useClientValue';
import { useAppState } from '@/state/AppState';

/**
 * Reading results aloud: on or off; with it on, each die or not, the voice (only voices on this device that speak the app
 * language) and the speed, with a sample to listen to. The live region of the Roll page is left as it is: a screen reader
 * already reads each result from it, so its users are told to keep this off rather than hear the result twice.
 */
export function ReadAloudSettings() {
  const { t, tCount, locale, language } = useI18n();
  const app = useAppState();
  const settings = app.settings;
  const supported = useClientValue(speechSupported, true);
  const voices = localVoices(useVoices(settings.readAloud), language);
  const voiceId = useId();
  const rateId = useId();
  const rate = t('settings.readAloudRateValue', {
    rate: formatNumber(settings.readAloudRate, locale, 1),
  });
  const chosen = pickVoice(voices, language, settings.readAloudVoice);

  const preview = () =>
    say(
      rollPhrase(
        PREVIEW_ROLL,
        { t, tCount, locale },
        { dice: settings.readAloudDice },
      )!,
      settings,
      language,
    );

  return (
    <>
      <Switch
        label={t('settings.readAloud')}
        description={
          supported
            ? t('settings.readAloudHelp')
            : t('settings.readAloudUnsupported')
        }
        checked={settings.readAloud}
        onChange={(readAloud) => app.updateSettings({ readAloud })}
        disabled={!supported && !settings.readAloud}
        testId="setting-read-aloud"
      />
      {settings.readAloud && supported && (
        <div
          className="space-y-4 border-l-2 border-border py-2 pl-4"
          data-testid="read-aloud-options"
        >
          <Switch
            label={t('settings.readAloudDice')}
            description={t('settings.readAloudDiceHelp', {
              max: MAX_SPOKEN_DICE,
            })}
            checked={settings.readAloudDice}
            onChange={(readAloudDice) => app.updateSettings({ readAloudDice })}
            testId="setting-read-aloud-dice"
          />
          {voices.length === 0 ? (
            <p
              role="status"
              className="text-sm text-danger"
              data-testid="read-aloud-no-voice"
            >
              {t('settings.readAloudNoVoice')}
            </p>
          ) : (
            <>
              <div>
                <label htmlFor={voiceId} className="text-sm font-semibold">
                  {t('settings.readAloudVoice')}
                </label>
                <select
                  id={voiceId}
                  className={`${input} mt-1`}
                  // A choice that does not speak this language shows as automatic, which is what is used.
                  value={
                    chosen?.voiceURI === settings.readAloudVoice
                      ? settings.readAloudVoice
                      : ''
                  }
                  onChange={(event) =>
                    app.updateSettings({ readAloudVoice: event.target.value })
                  }
                  data-testid="setting-read-aloud-voice"
                >
                  <option value="">{t('settings.readAloudVoiceAuto')}</option>
                  {voices.map((voice) => (
                    <option key={voice.voiceURI} value={voice.voiceURI}>
                      {voice.name} ({voice.lang})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor={rateId} className="text-sm font-semibold">
                    {t('settings.readAloudRate')}
                  </label>
                  <output
                    htmlFor={rateId}
                    className="text-sm tabular text-muted-foreground"
                  >
                    {rate}
                  </output>
                </div>
                <input
                  id={rateId}
                  type="range"
                  min={MIN_RATE * 10}
                  max={MAX_RATE * 10}
                  step={1}
                  value={Math.round(settings.readAloudRate * 10)}
                  aria-valuetext={rate}
                  onChange={(event) =>
                    app.updateSettings({
                      readAloudRate: Number(event.target.value) / 10,
                    })
                  }
                  className="mt-1 h-11 w-full cursor-pointer accent-accent"
                  data-testid="setting-read-aloud-rate"
                />
              </div>
              <button
                type="button"
                className={secondaryButton}
                onClick={preview}
                data-testid="read-aloud-preview"
              >
                <span aria-hidden="true">▶</span>
                {t('settings.readAloudPreview')}
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}

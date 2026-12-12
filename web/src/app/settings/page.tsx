'use client';

import { useState } from 'react';

import { OverlaySettings } from '@/components/overlay/OverlaySettings';
import { DiceSettings } from '@/components/roll3d/DiceSettings';
import { AppearanceSettings } from '@/components/settings/Appearance';
import { DataManagement } from '@/components/settings/DataManagement';
import { FeatureSettings } from '@/components/settings/Features';
import { ReadAloudSettings } from '@/components/settings/ReadAloudSettings';
import { SoundSettings } from '@/components/settings/SoundSettings';
import { Card } from '@/components/ui/Card';
import { Segmented } from '@/components/ui/Segmented';
import { Switch } from '@/components/ui/Switch';
import { chipButton } from '@/components/ui/classes';
import { requestMotionPermission } from '@/feedback/shake';
import { LANGUAGES, nativeName, type Language } from '@/i18n/languages';
import { useI18n } from '@/i18n/useI18n';
import {
  THEME_PREFERENCES,
  useTheme,
  type ThemePreference,
} from '@/appearance/useTheme';
import { useAppState } from '@/state/AppState';

export default function SettingsPage() {
  const { t, language, setLanguage } = useI18n();
  const { preference, setThemePreference } = useTheme();
  const app = useAppState();
  const [motionNote, setMotionNote] = useState('');
  const settings = app.settings;

  const toggleShake = async (on: boolean) => {
    if (!on) {
      app.updateSettings({ shake: false });
      return;
    }
    // iOS hands out motion data only after a permission asked for from a tap, which this is.
    const permission = await requestMotionPermission();
    if (permission === 'granted') {
      app.updateSettings({ shake: true });
      setMotionNote('');
    } else {
      setMotionNote(
        t(
          permission === 'unsupported'
            ? 'settings.shakeUnsupported'
            : 'settings.shakeDenied',
        ),
      );
    }
  };

  // The page is long on a phone (ten skins, twenty extras, a dozen sounds): an index at the top jumps to each part.
  const sections = [
    { id: 'appearance', label: t('settings.appearance') },
    { id: 'features', label: t('features.title') },
    { id: 'feedback', label: t('settings.feedback') },
    ...(settings.features.streamOverlay
      ? [{ id: 'overlay', label: t('overlay.title') }]
      : []),
    { id: 'hints', label: t('settings.hints') },
    ...(settings.features.share
      ? [{ id: 'sharing', label: t('settings.sharing') }]
      : []),
    { id: 'data', label: t('settings.data') },
  ];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t('settings.title')}</h1>
      <nav aria-label={t('settings.sections')} data-testid="settings-index">
        <ul className="flex flex-wrap gap-2">
          {sections.map((section) => (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                className={chipButton}
                data-testid={`settings-index-${section.id}`}
              >
                {section.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <Card id="appearance" title={t('settings.appearance')}>
        <div className="space-y-3">
          <Segmented<Language>
            label={t('settings.language')}
            options={LANGUAGES.map((value) => ({
              value,
              label: nativeName(value),
              lang: value,
            }))}
            value={language}
            onChange={setLanguage}
            testId="settings-language"
          />
          <Segmented<ThemePreference>
            label={t('settings.theme')}
            options={THEME_PREFERENCES.map((value) => ({
              value,
              label: t(`theme.${value}`),
            }))}
            value={preference}
            onChange={setThemePreference}
            testId="settings-theme"
          />
        </div>
        <AppearanceSettings />
      </Card>
      <FeatureSettings />
      <Card id="feedback" title={t('settings.feedback')}>
        <SoundSettings />
        <ReadAloudSettings />
        <DiceSettings />
        <Switch
          label={t('settings.shake')}
          description={t('settings.shakeHelp')}
          checked={settings.shake}
          onChange={(on) => void toggleShake(on)}
          testId="setting-shake"
        />
        {motionNote && (
          <p role="status" className="text-sm text-danger">
            {motionNote}
          </p>
        )}
      </Card>
      {settings.features.streamOverlay && (
        <div id="overlay">
          <OverlaySettings />
        </div>
      )}
      {/* The odds quiz links here (#hints). */}
      <div id="hints" className="scroll-mt-20">
        <Card title={t('settings.hints')}>
          <Switch
            label={t('settings.fallacy')}
            description={t('settings.fallacyHelp')}
            checked={settings.fallacyHint}
            onChange={(fallacyHint) => app.updateSettings({ fallacyHint })}
            testId="setting-fallacy"
          />
        </Card>
      </div>
      {/* Only matters for shared sessions, so only there with them. */}
      {settings.features.share && (
        <Card id="sharing" title={t('settings.sharing')}>
          <Switch
            label={t('settings.stun')}
            description={t('settings.stunHelp')}
            checked={settings.stun}
            onChange={(stun) => app.updateSettings({ stun })}
            testId="setting-stun"
          />
        </Card>
      )}
      <Card id="data" title={t('settings.data')}>
        <p className="mb-3 text-sm text-muted-foreground">
          {t(
            app.storageKind === 'memory'
              ? 'settings.storageMemory'
              : app.persisted
                ? 'settings.storagePersisted'
                : 'settings.storageBestEffort',
          )}
        </p>
        <DataManagement />
      </Card>
    </div>
  );
}

'use client';

import { useState } from 'react';

import { DiceSettings } from '@/components/roll3d/DiceSettings';
import { AppearanceSettings } from '@/components/settings/Appearance';
import { DataManagement } from '@/components/settings/DataManagement';
import { FeatureSettings } from '@/components/settings/Features';
import { Card } from '@/components/ui/Card';
import { Segmented } from '@/components/ui/Segmented';
import { Switch } from '@/components/ui/Switch';
import { requestMotionPermission } from '@/feedback/shake';
import { LANGUAGES, type Language } from '@/i18n/I18nProvider';
import { useI18n } from '@/i18n/useI18n';
import { useMediaQuery } from '@/lib/useClientValue';
import {
  THEME_PREFERENCES,
  useTheme,
  type ThemePreference,
} from '@/lib/useTheme';
import { useAppState } from '@/state/AppState';

export default function SettingsPage() {
  const { t, language, setLanguage } = useI18n();
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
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

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t('settings.title')}</h1>
      <Card title={t('settings.appearance')}>
        <div className="space-y-3">
          <Segmented<Language>
            label={t('settings.language')}
            options={LANGUAGES.map((value) => ({
              value,
              label: t(`languages.${value}`),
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
      <Card title={t('settings.feedback')}>
        <Switch
          label={t('settings.sound')}
          description={t('settings.soundHelp')}
          checked={settings.sound}
          onChange={(sound) => app.updateSettings({ sound })}
          testId="setting-sound"
        />
        <Switch
          label={t('settings.vibration')}
          description={
            reducedMotion
              ? t('settings.vibrationReduced')
              : t('settings.vibrationHelp')
          }
          checked={settings.vibration}
          onChange={(vibration) => app.updateSettings({ vibration })}
          testId="setting-vibration"
        />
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
      <Card title={t('settings.hints')}>
        <Switch
          label={t('settings.fallacy')}
          description={t('settings.fallacyHelp')}
          checked={settings.fallacyHint}
          onChange={(fallacyHint) => app.updateSettings({ fallacyHint })}
          testId="setting-fallacy"
        />
      </Card>
      {/* Only matters for shared sessions, so only there with them. */}
      {settings.features.share && (
        <Card title={t('settings.sharing')}>
          <Switch
            label={t('settings.stun')}
            description={t('settings.stunHelp')}
            checked={settings.stun}
            onChange={(stun) => app.updateSettings({ stun })}
            testId="setting-stun"
          />
        </Card>
      )}
      <Card title={t('settings.data')}>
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

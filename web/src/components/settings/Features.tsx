'use client';

import Link from 'next/link';

import { Card } from '@/components/ui/Card';
import { primaryButton, secondaryButton } from '@/components/ui/classes';
import { SkeletonPage } from '@/components/ui/Skeleton';
import { Switch } from '@/components/ui/Switch';
import { useI18n } from '@/i18n/useI18n';
import { useAppState } from '@/state/AppState';
import type { Feature } from '@/storage/schema';

/** The extras, grouped as the app is: what changes the Roll page, what adds to sessions, what is there to explore. */
export const FEATURE_GROUPS: readonly {
  readonly group: 'rolling' | 'sessions' | 'explore';
  readonly features: readonly Feature[];
}[] = [
  {
    group: 'rolling',
    features: [
      'favourites',
      'hiddenRolls',
      'manualEntry',
      'cameraReader',
      'smartDice',
      'tableMode',
      'rollClips',
      'streamOverlay',
      'gameMaster',
    ],
  },
  {
    group: 'sessions',
    features: [
      'players',
      'sessionCard',
      'stats',
      'trophies',
      'share',
      'startPlayer',
      'turnTimer',
    ],
  },
  {
    group: 'explore',
    features: ['diceWorkshop', 'learn', 'oddsLab', 'cheatSheets'],
  },
];

/** Settings → Features: one switch per extra, all off on a first visit. */
export function FeatureSettings() {
  const { t } = useI18n();
  const app = useAppState();
  return (
    <div id="features" className="scroll-mt-20">
      <Card title={t('features.title')} testId="feature-settings">
        <p className="text-sm text-muted-foreground">{t('features.intro')}</p>
        {FEATURE_GROUPS.map(({ group, features }) => (
          <div key={group} className="mt-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t(`features.group.${group}`)}
            </h3>
            <div className="divide-y divide-border">
              {features.map((feature) => (
                <Switch
                  key={feature}
                  label={t(`features.${feature}.label`)}
                  description={t(`features.${feature}.help`)}
                  checked={app.settings.features[feature]}
                  onChange={(on) => app.setFeature(feature, on)}
                  testId={`feature-${feature}`}
                />
              ))}
            </div>
          </div>
        ))}
      </Card>
    </div>
  );
}

/**
 * A page that belongs to an extra: shown when it is on; when it is off, a visit (a bookmark, a typed address) is no
 * dead end but offers to switch it on right here.
 */
export function FeatureGate({
  feature,
  children,
}: {
  feature: Feature;
  children: React.ReactNode;
}) {
  const app = useAppState();
  // Until the saved settings are in, placeholders: neither a page that may be off nor a notice for one that may be on.
  if (!app.ready) return <SkeletonPage />;
  if (app.settings.features[feature]) return children;
  return <FeatureOff feature={feature} />;
}

function FeatureOff({ feature }: { feature: Feature }) {
  const { t } = useI18n();
  const app = useAppState();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t(`features.${feature}.label`)}</h1>
      <Card title={t('features.off.title')} testId="feature-off">
        <p>{t(`features.${feature}.help`)}</p>
        <p className="mt-2 text-sm text-muted-foreground">
          {t('features.off.text')}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            className={primaryButton}
            onClick={() => app.setFeature(feature, true)}
            data-testid="feature-enable"
          >
            {t('features.off.enable')}
          </button>
          <Link href="/settings/#features" className={secondaryButton}>
            {t('features.off.settings')}
          </Link>
        </div>
      </Card>
    </div>
  );
}

/** A quiet note for a page that works with its extra off (a shared session someone was invited to): it offers the switch. */
export function FeatureNote({
  feature,
  text,
}: {
  feature: Feature;
  text: string;
}) {
  const { t } = useI18n();
  const app = useAppState();
  if (!app.ready || app.settings.features[feature]) return null;
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
      data-testid="feature-note"
    >
      <p className="flex-1">{text}</p>
      <button
        type="button"
        className={secondaryButton}
        onClick={() => app.setFeature(feature, true)}
        data-testid="feature-enable"
      >
        {t('features.off.enable')}
      </button>
    </div>
  );
}

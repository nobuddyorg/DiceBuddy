'use client';

import { BellCurve } from '@/components/learn/BellCurve';
import { DiceBoard } from '@/components/learn/DiceBoard';
import { LawOfLargeNumbers } from '@/components/learn/LawOfLargeNumbers';
import { Quiz } from '@/components/learn/Quiz';
import { FeatureGate } from '@/components/settings/Features';
import { Segmented } from '@/components/ui/Segmented';
import { useI18n } from '@/i18n/useI18n';
import { useHashTab } from '@/lib/useHashTab';

const TABS = ['board', 'bell', 'lln', 'quiz'] as const;

export default function LearnPage() {
  return (
    <FeatureGate feature="learn">
      <Learn />
    </FeatureGate>
  );
}

function Learn() {
  const { t } = useI18n();
  const [tab, setTab] = useHashTab(TABS);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t('learn.title')}</h1>
      <Segmented
        label={t('learn.tabs')}
        options={TABS.map((value) => ({
          value,
          label: t(`learn.tab.${value}`),
        }))}
        value={tab}
        onChange={setTab}
        testId="learn-tabs"
      />
      {tab === 'board' ? (
        <DiceBoard />
      ) : tab === 'bell' ? (
        <BellCurve />
      ) : tab === 'lln' ? (
        <LawOfLargeNumbers />
      ) : (
        <Quiz />
      )}
    </div>
  );
}

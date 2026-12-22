'use client';

import { useState } from 'react';

import { CompareLab } from '@/components/dice/CompareLab';
import { Forge } from '@/components/dice/Forge';
import { NamedDice } from '@/components/dice/NamedDice';
import { TestBench } from '@/components/dice/TestBench';
import { FeatureGate } from '@/components/settings/Features';
import { Segmented } from '@/components/ui/Segmented';
import { useI18n } from '@/i18n/useI18n';
import { useHashTab } from '@/lib/useHashTab';

const TABS = ['set', 'forge', 'bench', 'compare'] as const;

export default function DicePage() {
  return (
    <FeatureGate feature="diceWorkshop">
      <DiceWorkshop />
    </FeatureGate>
  );
}

function DiceWorkshop() {
  const { t } = useI18n();
  const [tab, setTab] = useHashTab(TABS);
  // A die's "Test it" opens the bench with that die picked.
  const [benchDie, setBenchDie] = useState<string>();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t('dice.title')}</h1>
      <Segmented
        label={t('dice.tabs')}
        options={TABS.map((value) => ({
          value,
          label: t(`dice.tab.${value}`),
        }))}
        value={tab}
        onChange={setTab}
        testId="dice-tabs"
      />
      {tab === 'set' ? (
        <NamedDice
          onTest={(dieId) => {
            setBenchDie(dieId);
            setTab('bench');
          }}
        />
      ) : tab === 'forge' ? (
        <Forge onShowDice={() => setTab('set')} />
      ) : tab === 'bench' ? (
        <TestBench initialDie={benchDie} />
      ) : (
        <CompareLab />
      )}
    </div>
  );
}

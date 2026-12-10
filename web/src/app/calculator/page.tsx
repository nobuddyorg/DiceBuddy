'use client';

import { Chances } from '@/components/calculator/Chances';
import { Reverse } from '@/components/calculator/Reverse';
import { UntilItWorks } from '@/components/calculator/UntilItWorks';
import { Segmented } from '@/components/ui/Segmented';
import { useI18n } from '@/i18n/useI18n';
import { useHashTab } from '@/lib/useHashTab';

const TABS = ['chances', 'until', 'reverse'] as const;

export default function CalculatorPage() {
  const { t } = useI18n();
  const [tab, setTab] = useHashTab(TABS);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t('calculator.title')}</h1>
      <Segmented
        label={t('calculator.tabs')}
        options={TABS.map((value) => ({
          value,
          label: t(`calculator.tab.${value}`),
        }))}
        value={tab}
        onChange={setTab}
        testId="calculator-tabs"
      />
      {tab === 'chances' && <Chances />}
      {tab === 'until' && <UntilItWorks />}
      {tab === 'reverse' && <Reverse />}
    </div>
  );
}

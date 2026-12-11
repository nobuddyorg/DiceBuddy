'use client';

import { useEffect } from 'react';

import { Chances } from '@/components/calculator/Chances';
import { Reverse } from '@/components/calculator/Reverse';
import { UntilItWorks } from '@/components/calculator/UntilItWorks';
import { Segmented } from '@/components/ui/Segmented';
import { useCalculatorLink } from '@/components/palette/links';
import { useI18n } from '@/i18n/useI18n';
import { useHashTab } from '@/lib/useHashTab';
import { useAppState } from '@/state/AppState';

const TABS = ['chances', 'until', 'reverse'] as const;

export default function CalculatorPage() {
  const { t } = useI18n();
  const [tab, setTab] = useHashTab(TABS);
  const app = useAppState();
  // A link (`?dice=3d6&atLeast=15`, or one from the palette) fills Chances afresh and shows it.
  const { link, nonce } = useCalculatorLink(
    (notation) => app.parse(notation).ok,
    app.ready,
  );
  useEffect(() => {
    if (nonce > 0) setTab('chances');
    // Only a new link switches the tab; setTab is a new function every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce]);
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
      {tab === 'chances' && <Chances key={nonce} initial={link} />}
      {tab === 'until' && <UntilItWorks />}
      {tab === 'reverse' && <Reverse />}
    </div>
  );
}

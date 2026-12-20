'use client';

import Link from 'next/link';
import { useEffect } from 'react';

import { Chances } from '@/components/calculator/Chances';
import { useWideCalculator } from '@/components/calculator/wide/layout';
import { Reverse } from '@/components/calculator/Reverse';
import { UntilItWorks } from '@/components/calculator/UntilItWorks';
import { FeatureNote } from '@/components/settings/Features';
import { secondaryButton } from '@/components/ui/classes';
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
  const wide = useWideCalculator();
  // A link (`?dice=3d6&atLeast=15`, `?tries=…`, `?goal=…`, or one from the palette) fills its tab afresh and shows it.
  const { link, nonce } = useCalculatorLink(
    (notation) => app.parse(notation).ok,
    app.ready,
  );
  useEffect(() => {
    // A link and its nonce change together, so only a new link switches the tab.
    if (nonce > 0) setTab(link?.tab ?? 'chances');
  }, [link, nonce, setTab]);
  // A link for the odds lab while it is off: say so, and offer the switch, rather than quietly showing less.
  const labLink =
    link !== undefined &&
    (link.tab ?? 'chances') === tab &&
    (link.die !== undefined ||
      link.hits !== undefined ||
      (link.tab === 'reverse' && link.dice.length > 0));
  const tabs = (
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
  );
  const sheetLink = app.settings.features.cheatSheets && (
    <Link
      href="/calculator/sheet/"
      className={secondaryButton}
      data-testid="calc-sheet-link"
    >
      {t('sheet.open')}
    </Link>
  );
  return (
    <div className={wide ? 'space-y-5' : 'space-y-4'}>
      {wide ? (
        // A wide screen has room for the tabs beside the title, so the question starts higher up.
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <h1 className="text-2xl font-bold">{t('calculator.title')}</h1>
          {tabs}
          <span className="flex-1" />
          {sheetLink}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-2xl font-bold">{t('calculator.title')}</h1>
            {sheetLink}
          </div>
          {tabs}
        </>
      )}
      {labLink && <FeatureNote feature="oddsLab" text={t('oddsLab.linkOff')} />}
      {tab === 'chances' && (
        <Chances key={nonce} initial={link?.tab ? undefined : link} />
      )}
      {tab === 'until' && (
        <UntilItWorks
          key={nonce}
          initial={link?.tab === 'until' ? link : undefined}
        />
      )}
      {tab === 'reverse' && (
        <Reverse
          key={nonce}
          initial={link?.tab === 'reverse' ? link : undefined}
        />
      )}
    </div>
  );
}

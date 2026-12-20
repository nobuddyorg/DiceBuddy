'use client';

import { useI18n } from '@/i18n/useI18n';
import { useMediaQuery } from '@/lib/useClientValue';

import { InfoButton } from '../../ui/Info';

/** From `lg` up the Calculator asks in a sentence and answers beside it (the page widens with it, widePages.ts). */
export function useWideCalculator(): boolean {
  return useMediaQuery('(min-width: 64rem)');
}

/**
 * The question's card on a wide screen: a small heading with the card's actions, the sentence, what each pool field
 * reads as, and the strip that fills the pool being edited.
 */
export function QuestionCard({
  actions,
  sentence,
  messages,
  picker,
  testId,
}: {
  actions?: React.ReactNode;
  sentence: React.ReactNode;
  messages?: React.ReactNode;
  picker?: React.ReactNode;
  testId?: string;
}) {
  const { t } = useI18n();
  return (
    <section className="surface card" data-testid={testId}>
      <div className="flex flex-wrap items-center gap-3 px-6 pt-4">
        <h2 className="text-sm font-semibold text-muted-foreground">
          {t('calculator.question')}
        </h2>
        <span className="flex-1" />
        {actions}
      </div>
      <div className="space-y-2 px-6 pt-3 pb-5">
        {sentence}
        {messages && (
          <div className="flex flex-wrap gap-x-5 gap-y-1">{messages}</div>
        )}
      </div>
      {picker && (
        <div className="rounded-b-[var(--radius-card)] border-t border-border bg-muted/50">
          {picker}
        </div>
      )}
    </section>
  );
}

/** A figure as a small chip beside a chart (mean, median): label, value and its "i", as Figure has them. */
export function ChipFigure({
  label,
  value,
  info,
  infoTitle,
  testId,
}: {
  label: string;
  value: string;
  info: React.ReactNode;
  infoTitle: string;
  testId?: string;
}) {
  return (
    <div
      className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-muted py-1 pr-1 pl-3 text-sm text-muted-foreground"
      data-figure
      data-testid={testId}
    >
      {label}
      <span className="font-bold text-foreground tabular" data-figure-value>
        {value}
      </span>
      <InfoButton title={infoTitle}>{info}</InfoButton>
    </div>
  );
}

/** A figure with a big value, for the answer a card leads with: label and "i" above, the value, a line under it. */
export function LeadFigure({
  label,
  value,
  note,
  info,
  infoTitle,
  testId,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  note?: React.ReactNode;
  info: React.ReactNode;
  infoTitle: string;
  testId?: string;
}) {
  return (
    <div className="flex flex-col gap-1" data-figure data-testid={testId}>
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {label}
        <InfoButton title={infoTitle}>{info}</InfoButton>
      </div>
      <div className="tabular font-extrabold tracking-tight" data-figure-value>
        {value}
      </div>
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
    </div>
  );
}

/** A figure in a row of them under a lead figure: label with its "i", and the value. */
export function SideFigure({
  label,
  value,
  info,
  infoTitle,
  testId,
}: {
  label: string;
  value: string;
  info: React.ReactNode;
  infoTitle: string;
  testId?: string;
}) {
  return (
    <div className="flex flex-col gap-1" data-figure data-testid={testId}>
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {label}
        <InfoButton title={infoTitle}>{info}</InfoButton>
      </div>
      <div className="text-2xl font-bold tabular" data-figure-value>
        {value}
      </div>
    </div>
  );
}

/** "about 1 in 11": the chance as odds, which reads easier than a small percentage. */
export function useOneIn() {
  const { t, locale } = useI18n();
  return (probability: number) => {
    if (probability <= 0) return t('calculator.never');
    if (probability >= 1) return t('calculator.always');
    const n = 1 / probability;
    return t('calculator.oneIn', {
      n: new Intl.NumberFormat(locale, {
        maximumFractionDigits: n < 10 ? 1 : 0,
      }).format(n),
    });
  };
}

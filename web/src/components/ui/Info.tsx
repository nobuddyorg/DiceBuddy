'use client';

import { useState } from 'react';

import { useI18n } from '@/i18n/useI18n';

import { Dialog } from './Dialog';

/** The small "i" next to a figure: opens how it was calculated, the formula and the values that went in. */
export function InfoButton({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-control-border font-serif text-xs font-semibold italic text-muted-foreground transition-colors hover:border-accent hover:text-accent"
        aria-label={t('info.open', { title })}
        onClick={() => setOpen(true)}
        data-info
      >
        i
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        testId="info-dialog"
      >
        {children}
      </Dialog>
    </>
  );
}

/** A formula, set apart and in a monospace font so indices and operators line up. */
export function Formula({ children }: { children: React.ReactNode }) {
  return (
    <p className="overflow-x-auto rounded-md border border-border bg-muted px-3 py-2 font-mono text-sm">
      {children}
    </p>
  );
}

/** The values that went into a figure, as a definition list. */
export function Inputs({
  rows,
}: {
  rows: readonly (readonly [string, React.ReactNode])[];
}) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      {rows.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="text-muted-foreground">{name}</dt>
          <dd className="tabular font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A figure the app shows: label, value and its explanation. Every figure goes through this (checked by e2e). */
export function Figure({
  label,
  value,
  info,
  infoTitle,
  testId,
  large,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  info: React.ReactNode;
  infoTitle: string;
  testId?: string;
  large?: boolean;
}) {
  return (
    // In a narrow `@container/figures` (three figures side by side would not fit their labels next to their buttons:
    // "Mindestens" on a phone) each figure is a row of its own: label, value, button.
    <div
      className="flex items-start justify-between gap-2 @max-md/figures:items-center"
      data-figure
      data-testid={testId}
    >
      <div className="min-w-0 @max-md/figures:flex @max-md/figures:flex-1 @max-md/figures:items-baseline @max-md/figures:justify-between @max-md/figures:gap-3">
        <div className="eyebrow">{label}</div>
        <div
          className={`tabular mt-0.5 font-semibold tracking-tight @max-md/figures:mt-0 ${large ? 'text-3xl' : 'text-xl'}`}
          data-figure-value
        >
          {value}
        </div>
      </div>
      <InfoButton title={infoTitle}>{info}</InfoButton>
    </div>
  );
}

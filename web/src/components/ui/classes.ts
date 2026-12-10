const base =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50';

export const primaryButton = `${base} bg-accent text-accent-foreground hover:brightness-110`;
export const secondaryButton = `${base} border border-control-border bg-card text-foreground hover:bg-muted`;
export const quietButton = `${base} text-foreground hover:bg-muted`;
export const dangerButton = `${base} border border-danger text-danger hover:bg-muted`;
export const chipButton =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-control-border bg-card px-3 text-sm font-semibold tabular hover:bg-muted aria-pressed:bg-accent aria-pressed:text-accent-foreground aria-pressed:border-accent';
export const card = 'rounded-2xl border border-border bg-card p-4 card-lift';
export const input =
  'min-h-11 w-full rounded-xl border border-control-border bg-card px-3 text-base text-foreground placeholder:text-muted-foreground';
export const label = 'text-sm font-semibold text-foreground';
export const sectionTitle = 'text-lg font-bold';

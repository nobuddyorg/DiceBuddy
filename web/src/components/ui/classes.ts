const base =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-[background-color,border-color,color,transform] active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0';

export const primaryButton = `${base} bg-accent text-accent-foreground hover:bg-accent-hover`;
export const secondaryButton = `${base} border border-control-border bg-card text-foreground hover:bg-muted`;
export const quietButton = `${base} text-foreground hover:bg-muted`;
export const dangerButton = `${base} border border-danger text-danger hover:bg-danger/10`;
export const chipButton =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-control-border bg-card px-3 text-sm font-semibold tabular transition-colors hover:bg-muted aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background';
export const card = 'rounded-xl border border-border bg-card p-4 sm:p-5';
export const input =
  'min-h-11 w-full rounded-lg border border-control-border bg-card px-3 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-accent';
export const label = 'text-sm font-semibold text-foreground';
export const sectionTitle = 'text-base font-semibold';

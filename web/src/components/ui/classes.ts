// `press` (globals.css): colours fade quickly, a press sinks the control a touch and it springs back on release.
const base =
  'press inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50';

export const primaryButton = `${base} bg-accent text-accent-foreground hover:bg-accent-hover`;
export const secondaryButton = `${base} border border-control-border bg-card text-foreground shadow-[inset_0_1px_0_var(--highlight)] hover:bg-muted`;
export const quietButton = `${base} text-foreground hover:bg-muted`;
export const dangerButton = `${base} border border-danger text-danger hover:bg-danger/10`;
export const chipButton =
  'press inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-control-border bg-card px-3 text-sm font-semibold tabular hover:bg-muted aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background';
// `surface` (globals.css): the palette's card colour, hairline, top highlight, radius and shadow. `card` marks a card
// for a world skin (themes/world.css), which gives it room for its corner ornaments and, turned all the way up, a frame.
export const card = 'surface card p-4 sm:p-5';
// A plain panel beside the cards (the roll's switches, whose turn it is): the card's radius and colour, no title.
export const panel =
  'rounded-[var(--radius-card)] border border-border bg-card px-4 sm:px-5';
const field =
  'min-h-11 rounded-lg border border-control-border bg-card px-3 text-base text-foreground transition-[border-color,box-shadow] placeholder:text-muted-foreground focus-visible:border-accent';
export const input = `${field} w-full`;
/**
 * A name field with its button beside it (save a favourite, add a player, rename): the button keeps its label on one
 * line and the field takes the rest; where the field would get narrower than 10rem, the button moves under it.
 */
export const inlineForm = 'flex flex-wrap gap-2';
export const inlineInput = `${field} min-w-0 flex-1 basis-40`;
export const inlineButton = `${secondaryButton} shrink-0`;
/** A field for a few digits (how many players): the input's look, as wide as its number. */
export const shortInput = `${field} w-24`;
export const label = 'text-sm font-semibold text-foreground';
export const sectionTitle = 'text-base font-semibold';

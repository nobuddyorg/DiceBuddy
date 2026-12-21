import type { Face } from '@/engine/dice';
import { formatFace } from '@/lib/format';

/**
 * One die's face, drawn as a tile; `label` names the die (d6, Red) under it. `small` tiles, without a label, fit a
 * group of twenty dice into a few lines: the group names the die.
 */
export function DieTile({
  face,
  negative,
  label,
  colour,
  animate,
  small,
  large,
}: {
  face: Face;
  /** A die taken away from the total (the d4 of `1d20-1d4`): its face is shown with a minus sign. */
  negative?: boolean;
  label?: string;
  colour?: string;
  animate?: boolean;
  small?: boolean;
  /** The tray's tiles on a wide screen: big, on the card's surface so they stand out of the tray. */
  large?: boolean;
}) {
  const text = formatFace(face, negative);
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div
        className={`numeral die-tile relative flex items-center justify-center overflow-hidden border border-control-border font-semibold tracking-tight tabular ${small ? 'h-8 min-w-8 rounded-md bg-muted px-1 text-sm' : large ? 'h-20 min-w-20 rounded-2xl bg-card px-3 text-4xl shadow-[var(--card-shadow)]' : 'h-14 min-w-14 rounded-lg bg-muted px-2 text-2xl'} ${animate ? 'tumble' : ''}`}
      >
        {text}
        {colour && (
          <span
            className={`absolute inset-x-0 bottom-0 ${small ? 'h-0.5' : large ? 'h-1.5' : 'h-1'}`}
            style={{ background: colour }}
          />
        )}
      </div>
      {label !== undefined && (
        <span
          className={`truncate font-medium text-muted-foreground ${large ? 'max-w-24 text-xs' : 'max-w-16 text-[0.6875rem]'}`}
        >
          {label}
        </span>
      )}
    </div>
  );
}

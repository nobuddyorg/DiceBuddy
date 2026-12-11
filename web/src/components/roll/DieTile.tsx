import type { Face } from '@/engine/dice';

/**
 * One die's face, drawn as a tile; `label` names the die (d6, Red) under it. `small` tiles, without a label, fit a
 * group of twenty dice into a few lines: the group names the die.
 */
export function DieTile({
  face,
  label,
  colour,
  animate,
  small,
}: {
  face: Face;
  label?: string;
  colour?: string;
  animate?: boolean;
  small?: boolean;
}) {
  const text = String(face);
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div
        className={`numeral die-tile relative flex items-center justify-center overflow-hidden border border-control-border bg-muted font-semibold tracking-tight tabular ${small ? 'h-8 min-w-8 rounded-md px-1 text-sm' : 'h-14 min-w-14 rounded-lg px-2 text-2xl'} ${animate ? 'tumble' : ''}`}
      >
        {text}
        {colour && (
          <span
            className={`absolute inset-x-0 bottom-0 ${small ? 'h-0.5' : 'h-1'}`}
            style={{ background: colour }}
          />
        )}
      </div>
      {label !== undefined && (
        <span className="max-w-16 truncate text-[0.6875rem] font-medium text-muted-foreground">
          {label}
        </span>
      )}
    </div>
  );
}

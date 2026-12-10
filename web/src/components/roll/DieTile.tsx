import type { Face } from '@/engine/dice';

/** One die's face, drawn as a tile; `label` names the die (d6, Red) under it. */
export function DieTile({
  face,
  label,
  colour,
  animate,
}: {
  face: Face;
  label: string;
  colour?: string;
  animate?: boolean;
}) {
  const text = String(face);
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div
        className={`relative flex h-14 min-w-14 items-center justify-center overflow-hidden rounded-lg border border-control-border bg-muted px-2 text-2xl font-semibold tracking-tight tabular ${animate ? 'tumble' : ''}`}
      >
        {text}
        {colour && (
          <span
            className="absolute inset-x-0 bottom-0 h-1"
            style={{ background: colour }}
          />
        )}
      </div>
      <span className="max-w-16 truncate text-[0.6875rem] font-medium text-muted-foreground">
        {label}
      </span>
    </div>
  );
}

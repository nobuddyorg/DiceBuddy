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
    <div className="flex flex-col items-center gap-1">
      <div
        className={`flex h-14 min-w-14 items-center justify-center rounded-xl border-2 border-control-border bg-card px-2 text-2xl font-bold tabular shadow-sm ${animate ? 'tumble' : ''}`}
        style={colour ? { borderColor: colour } : undefined}
      >
        {text}
      </div>
      <span className="max-w-16 truncate text-xs text-muted-foreground">
        {label}
      </span>
    </div>
  );
}

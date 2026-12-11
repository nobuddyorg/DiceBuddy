import type { Distribution } from '@/engine/distribution';

/**
 * A small picture of a distribution: one bar per total, the asked-about totals in the accent. Decorative: the figures
 * next to it say the same in words, so it is hidden from screen readers.
 */
export function MiniDistribution({
  distribution,
  highlighted,
  className = 'h-10 w-full',
}: {
  distribution: Distribution;
  highlighted: (value: number) => boolean;
  className?: string;
}) {
  const { min, probabilities } = distribution;
  // Thousands of totals would be thousands of hairlines: neighbours are merged into at most 120 bars.
  const bucket = Math.max(1, Math.ceil(probabilities.length / 120));
  const bars: { value: number; probability: number; on: boolean }[] = [];
  for (let i = 0; i < probabilities.length; i += bucket) {
    const slice = probabilities.slice(i, i + bucket);
    bars.push({
      value: min + i,
      probability: slice.reduce((sum, p) => sum + p, 0),
      on: slice.some((_, j) => highlighted(min + i + j)),
    });
  }
  const top = Math.max(...bars.map((bar) => bar.probability)) || 1;
  const width = bars.length;
  return (
    <svg
      viewBox={`0 0 ${width} 40`}
      preserveAspectRatio="none"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {bars.map((bar, index) => {
        const height = Math.max(0.6, (bar.probability / top) * 38);
        return (
          <rect
            key={bar.value}
            x={index + 0.1}
            y={40 - height}
            width={0.8}
            height={height}
            rx={0.2}
            className={bar.on ? 'fill-accent' : 'fill-muted-foreground/35'}
          />
        );
      })}
    </svg>
  );
}

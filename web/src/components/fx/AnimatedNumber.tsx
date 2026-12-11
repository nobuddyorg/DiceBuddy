'use client';

import { useCountUp } from '@/lib/useMotion';

/**
 * A number that counts to its value (useCountUp). Screen readers get the final value only, never the digits in between;
 * the counting digits are tabular, so the width holds still while they run.
 */
export function AnimatedNumber({
  value,
  format = String,
  from,
  duration,
  className = '',
}: {
  value: number;
  format?: (value: number) => string;
  from?: number;
  duration?: number;
  className?: string;
}) {
  const shown = useCountUp(value, { from, duration });
  return (
    <span className={`tabular ${className}`}>
      <span aria-hidden="true">{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}

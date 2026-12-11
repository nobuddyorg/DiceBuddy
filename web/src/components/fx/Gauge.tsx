'use client';

import { useEffect, useState } from 'react';

/**
 * A ring filled to `value` (0–1) in the accent. The fill sweeps in from empty when the ring appears and glides to every
 * new value: the registered `--gauge` property is what transitions (globals.css), so it costs no JavaScript per frame.
 * Decorative unless `label` is given, which makes it an image with that name; put the figure itself in text nearby.
 */
export function Gauge({
  value,
  size = 48,
  thickness = 6,
  label,
  className = '',
  children,
}: {
  value: number;
  size?: number;
  thickness?: number;
  label?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    // One frame at zero first, so the transition has somewhere to start from.
    const frame = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const percent = Math.min(100, Math.max(0, value * 100));

  return (
    <span
      className={`relative inline-grid place-items-center ${className}`}
      style={{ width: size, height: size }}
      {...(label
        ? { role: 'img', 'aria-label': label }
        : { 'aria-hidden': true })}
    >
      <span
        className="gauge absolute inset-0"
        style={
          {
            '--gauge': entered ? percent : 0,
            '--gauge-thickness': `${thickness}px`,
          } as React.CSSProperties
        }
      />
      {children}
    </span>
  );
}

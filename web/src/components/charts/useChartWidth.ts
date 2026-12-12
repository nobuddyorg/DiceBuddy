'use client';

import { useLayoutEffect, useRef, useState } from 'react';

/**
 * The width a chart takes on the page, in CSS pixels, kept up to date as it changes. A chart draws in these units, so
 * its axis labels are the size they say on a phone as on a desktop: a fixed 640-unit drawing squeezed into a phone's
 * card shrank 11 px labels to 5 px. `fallback` is the width before the first measurement (and where there is none).
 */
export function useChartWidth<T extends Element>(fallback: number) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const measured = Math.round(element.getBoundingClientRect().width);
      if (measured > 0) setWidth(measured);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

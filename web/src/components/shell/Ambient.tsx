'use client';

import { useSyncExternalStore } from 'react';

import { useTheme } from '@/lib/useTheme';
import { theme, type ThemeDefinition } from '@/lib/themes';

/**
 * The background components a theme can draw behind the page (lib/themes.ts `layer`). Only the active theme's is
 * mounted; a heavier one can be swapped for a lazily loaded component here without touching anything else.
 */
const LAYERS: Record<
  NonNullable<ThemeDefinition['layer']>,
  () => React.ReactNode
> = {
  aurora: AuroraLayer,
};

/**
 * The layer behind the content, for what the page background cannot draw: the grain when it is on, and the theme's
 * own background component if it has one. The theme's light and pattern (--ambient, --pattern) are painted on the page
 * background itself (globals.css). This layer is fixed and composited, which costs every frame something, so it is
 * mounted only when there is something to show. While the tab is hidden, anything moving in it is paused outright
 * rather than left to the browser's throttling.
 */
export function Ambient() {
  const hidden = usePageHidden();
  const { palette, grain } = useTheme();
  const layer = theme(palette).layer;
  const Layer = layer && LAYERS[layer];
  if (!Layer && !grain) return null;
  return (
    <div
      className="ambient print:hidden"
      aria-hidden="true"
      data-paused={hidden || undefined}
    >
      {Layer && <Layer />}
    </div>
  );
}

/** Aurora's mesh: three soft discs of light that drift (themes/aurora.css). */
function AuroraLayer() {
  return (
    <div className="ambient-layer">
      <div className="aurora aurora-1" />
      <div className="aurora aurora-2" />
      <div className="aurora aurora-3" />
    </div>
  );
}

function subscribeVisibility(onChange: () => void) {
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}

function usePageHidden(): boolean {
  return useSyncExternalStore(
    subscribeVisibility,
    () => document.hidden,
    () => false,
  );
}

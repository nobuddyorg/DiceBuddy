'use client';

import { useEffect } from 'react';

import {
  appearanceAttributes,
  backgroundFor,
  type Appearance,
} from '@/lib/appearance';
import { mirrorAppearance, useTheme } from '@/lib/useTheme';
import { useAppState } from '@/state/AppState';

/** Puts an appearance's attributes on <html> (the head script did the same before the first paint). */
export function applyAppearance(appearance: Appearance): void {
  const root = document.documentElement;
  for (const [name, value] of Object.entries(
    appearanceAttributes(appearance),
  )) {
    if (value === undefined) root.removeAttribute(name);
    else if (root.getAttribute(name) !== value) root.setAttribute(name, value);
  }
}

/**
 * Keeps the page in the look the settings store holds: the attributes on <html>, the localStorage copy the head script
 * reads next time, and the browser's address bar colour. Until the saved settings are in, it leaves alone what the
 * head script set, so the defaults never flash over a stored look.
 */
export function useAppearance(): void {
  const { ready, settings } = useAppState();
  // Also mounted where the header is not (table mode), so data-theme follows a palette's fixed scheme everywhere.
  const { resolved } = useTheme();
  const appearance = settings.appearance;

  useEffect(() => {
    if (!ready) return;
    applyAppearance(appearance);
    mirrorAppearance(appearance);
  }, [ready, appearance]);

  useEffect(() => {
    if (!ready) return;
    const colour = backgroundFor(appearance.palette, resolved);
    for (const meta of document.querySelectorAll<HTMLMetaElement>(
      'meta[name="theme-color"]',
    ))
      meta.content = colour;
  }, [ready, appearance.palette, resolved]);
}

'use client';

import { useEffect } from 'react';

import {
  appearanceAttributes,
  lookBackground,
  SKIN_FONTS_ID,
  type Appearance,
} from '@/lib/appearance';
import { fontFaceCss, fontLoads } from '@/lib/skinCss';
import { worldSkin } from '@/lib/worldSkins';
import { mirrorAppearance, useTheme } from '@/lib/useTheme';
import { useAppState } from '@/state/AppState';

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

/** Puts an appearance's attributes on <html> (the head script did the same before the first paint), and its fonts. */
export function applyAppearance(appearance: Appearance): void {
  const root = document.documentElement;
  for (const [name, value] of Object.entries(
    appearanceAttributes(appearance),
  )) {
    if (value === undefined) root.removeAttribute(name);
    else if (root.getAttribute(name) !== value) root.setAttribute(name, value);
  }
  applySkinFonts(appearance);
}

/**
 * The active skin's @font-face rules in a <style> of their own, and nothing for no skin: a font is fetched only for the
 * world someone chose. The files are asked for at once rather than when text first needs them, so the service worker
 * has them before the visitor goes offline (public/sw.js keeps them in a cache of their own).
 */
function applySkinFonts(appearance: Appearance): void {
  const skin = worldSkin(appearance.skin);
  let style = document.getElementById(SKIN_FONTS_ID);
  if (!skin) {
    style?.remove();
    return;
  }
  const css = fontFaceCss(skin, basePath);
  if (!style) {
    style = document.createElement('style');
    style.id = SKIN_FONTS_ID;
    document.head.append(style);
  }
  if (style.textContent !== css) style.textContent = css;
  for (const font of fontLoads(skin))
    void document.fonts?.load(font).catch(() => undefined);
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
    const colour = lookBackground(appearance, resolved);
    for (const meta of document.querySelectorAll<HTMLMetaElement>(
      'meta[name="theme-color"]',
    ))
      meta.content = colour;
  }, [ready, appearance, resolved]);
}

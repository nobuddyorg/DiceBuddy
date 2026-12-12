'use client';

import { useEffect } from 'react';

import {
  appearanceAttributes,
  CUSTOM_SKIN_STORAGE_KEY,
  lookBackground,
  SKIN_FONTS_ID,
  type Appearance,
} from '@/appearance/appearance';
import { customSkinStylesheet, skinPageCss } from '@/appearance/customSkin';
import { fontLoads } from '@/appearance/skinCss';
import {
  isCustomSkinId,
  listCustomSkins,
  worldSkin,
  type WorldSkin,
} from '@/appearance/worldSkins';
import { mirrorAppearance, useTheme } from '@/appearance/useTheme';
import { useAppState } from '@/state/AppState';

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

/** The id of the <style> with the tokens of every skin made on the device, for their previews in Settings. */
const CUSTOM_SKINS_ID = 'custom-skins';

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

/** The text of a <style> in the head, made if it is not there; removed when `css` is undefined. */
export function headStyle(id: string, css: string | undefined): void {
  let style = document.getElementById(id);
  if (css === undefined) {
    style?.remove();
    return;
  }
  if (!style) {
    style = document.createElement('style');
    style.id = id;
    document.head.append(style);
  }
  if (style.textContent !== css) style.textContent = css;
}

/**
 * The active skin's @font-face rules in a <style> of their own (a skin made on the device brings its tokens there too),
 * and nothing for no skin: a font is fetched only for the world someone chose. The files are asked for at once rather
 * than when text first needs them, so the service worker has them before the visitor goes offline (public/sw.js keeps
 * them in a cache of their own).
 */
function applySkinFonts(appearance: Appearance): void {
  const skin = worldSkin(appearance.skin);
  headStyle(SKIN_FONTS_ID, skin && skinPageCss(skin, basePath));
  if (!skin) return;
  for (const font of fontLoads(skin))
    void document.fonts?.load(font).catch(() => undefined);
}

/** Keeps the copy of a skin made on the device that the head script reads in step with the one on, if any. */
function mirrorCustomSkin(skin: WorldSkin | undefined): void {
  try {
    if (!skin || !isCustomSkinId(skin.id)) {
      localStorage.removeItem(CUSTOM_SKIN_STORAGE_KEY);
      return;
    }
    localStorage.setItem(
      CUSTOM_SKIN_STORAGE_KEY,
      JSON.stringify({
        id: skin.id,
        effect: skin.effect,
        css: skinPageCss(skin, basePath),
      }),
    );
  } catch {
    // Site data blocked: the skin still applies once the app has loaded, just not before the first paint.
  }
}

/**
 * Keeps the page in the look the settings store holds: the attributes on <html>, the localStorage copy the head script
 * reads next time, and the browser's address bar colour. Until the saved settings are in, it leaves alone what the
 * head script set, so the defaults never flash over a stored look.
 */
export function useAppearance(): void {
  const { ready, settings, customSkins } = useAppState();
  // Also mounted where the header is not (table mode), so data-theme follows a palette's fixed scheme everywhere.
  const { resolved } = useTheme();
  const appearance = settings.appearance;

  // A skin made on the device changes without the settings changing: its record is in the dependencies too.
  useEffect(() => {
    if (!ready) return;
    const custom = listCustomSkins();
    headStyle(
      CUSTOM_SKINS_ID,
      custom.length > 0 ? customSkinStylesheet(custom) : undefined,
    );
    applyAppearance(appearance);
    mirrorAppearance(appearance);
    mirrorCustomSkin(worldSkin(appearance.skin));
  }, [ready, appearance, customSkins]);

  useEffect(() => {
    if (!ready) return;
    const colour = lookBackground(appearance, resolved);
    for (const meta of document.querySelectorAll<HTMLMetaElement>(
      'meta[name="theme-color"]',
    ))
      meta.content = colour;
  }, [ready, appearance, resolved, customSkins]);
}

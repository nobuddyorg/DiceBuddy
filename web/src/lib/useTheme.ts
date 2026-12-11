'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';

import {
  APPEARANCE_STORAGE_KEY,
  lookFixedScheme,
  lookScheme,
  parseAppearance,
  type Appearance,
} from './appearance';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'theme';
export const THEME_MEDIA_QUERY = '(prefers-color-scheme: dark)';
export const THEME_PREFERENCES: readonly ThemePreference[] = [
  'system',
  'light',
  'dark',
];

/** The preference a stored string names; 'system' is never stored, so it and no choice are the same. */
export function normalizePreference(stored: string | null): ThemePreference {
  return stored === 'light' || stored === 'dark' ? stored : 'system';
}

/** The three the visitor chooses between, resolved to the two that exist. */
export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}

/** The preference after `preference` in the toggle's cycle: system, light, dark, then system again. */
export function nextThemePreference(
  preference: ThemePreference,
): ThemePreference {
  const index = THEME_PREFERENCES.indexOf(preference);
  return THEME_PREFERENCES[(index + 1) % THEME_PREFERENCES.length];
}

// localStorage fires `storage` only in other tabs, so a same-tab change needs its own event.
const THEME_CHANGE_EVENT = 'dicebuddy:theme';

function subscribePreference(onChange: () => void) {
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

function readPreference(): ThemePreference {
  try {
    return normalizePreference(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    // Site data blocked: the choice cannot be stored, so the OS decides.
    return 'system';
  }
}

function readAppearanceMirror(): string | null {
  try {
    return localStorage.getItem(APPEARANCE_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Copies the look from the settings store into localStorage, where the head script finds it before the next first
 * paint, and tells every useTheme on the page. A no-op when the copy is current.
 */
export function mirrorAppearance(appearance: Appearance): void {
  const serialized = JSON.stringify(appearance);
  try {
    if (localStorage.getItem(APPEARANCE_STORAGE_KEY) === serialized) return;
    localStorage.setItem(APPEARANCE_STORAGE_KEY, serialized);
  } catch {
    // Site data blocked: the look still applies for this visit, it just starts from the default next time.
    return;
  }
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

const subscribeNever = () => () => undefined;

function subscribeSystem(onChange: () => void) {
  const media = window.matchMedia(THEME_MEDIA_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function readSystemPrefersDark(): boolean {
  return window.matchMedia(THEME_MEDIA_QUERY).matches;
}

/**
 * The stored preference, the system scheme and a setter; the resolved theme lands on `<html data-theme>`.
 * A palette made for one scheme (Midnight is dark, Porcelain light) keeps it, whatever the preference, unless a world
 * skin is on: skins come in both.
 */
export function useTheme() {
  // Read as an external store, not copied into state, so two mounted controls can never disagree.
  const preference = useSyncExternalStore<ThemePreference>(
    subscribePreference,
    readPreference,
    () => 'system',
  );
  const systemPrefersDark = useSyncExternalStore(
    subscribeSystem,
    readSystemPrefersDark,
    () => false,
  );

  const mirrored = useSyncExternalStore<string | null>(
    subscribePreference,
    readAppearanceMirror,
    () => null,
  );
  const appearance = useMemo(() => parseAppearance(mirrored), [mirrored]);
  const palette = appearance.palette;

  const chosen = resolveTheme(preference, systemPrefersDark);
  const resolved = lookScheme(appearance, chosen);

  // The head script set the attribute before the first paint; while the static HTML hydrates, the stores read their
  // server values, so writing then could flash the wrong scheme for a frame.
  const hydrated = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  useEffect(() => {
    if (!hydrated) return;
    const root = document.documentElement;
    if (root.getAttribute('data-theme') !== resolved)
      root.setAttribute('data-theme', resolved);
  }, [hydrated, resolved]);

  const setThemePreference = (next: ThemePreference) => {
    try {
      if (next === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
      else localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Site data blocked: the choice cannot be stored, and the toggle stays honest about it.
    }
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  };

  return {
    preference,
    resolved,
    /** The scheme the visitor's choice comes to before a palette fixes it: what a skin is shown in. */
    chosen,
    setThemePreference,
    /** The theme on screen, as the head script left it or the settings last set it. */
    palette,
    /** The scheme the palette is fixed to, when it is: the light/dark choice then waits for another palette. */
    fixed: lookFixedScheme(appearance),
    /** Whether the grain is on, from the same copy. */
    grain: appearance.grain,
    /** The world skin on screen, or none, from the same copy. */
    skin: appearance.skin,
    /** Whether the skin is turned all the way up, from the same copy. */
    extreme: appearance.extreme,
  };
}

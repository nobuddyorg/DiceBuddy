'use client';

import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';

import { poolModifier } from '@/engine/dice';
import type { Language } from '@/i18n/languages';
import { useI18n } from '@/i18n/useI18n';
import { useAppState } from '@/state/AppState';
import { cachedRollOdds, signedFaces } from '@/state/rolls';
import type { RollRecord, Settings } from '@/storage/schema';

import { pickVoice, rollPhrase } from './speech';

/** Whether this browser can read text aloud at all. */
export function speechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    'SpeechSynthesisUtterance' in window
  );
}

const NO_VOICES: readonly SpeechSynthesisVoice[] = [];

// getVoices() hands out a new list on every call; the store keeps one until the browser says the voices changed.
let voices: readonly SpeechSynthesisVoice[] | undefined;

function subscribeVoices(onChange: () => void): () => void {
  if (!speechSupported()) return () => undefined;
  const update = () => {
    voices = window.speechSynthesis.getVoices();
    onChange();
  };
  window.speechSynthesis.addEventListener('voiceschanged', update);
  return () =>
    window.speechSynthesis.removeEventListener('voiceschanged', update);
}

function readVoices(): readonly SpeechSynthesisVoice[] {
  if (!speechSupported()) return NO_VOICES;
  // Some browsers load their voices only once asked, and answer the first time with none: voiceschanged follows.
  voices ??= window.speechSynthesis.getVoices();
  return voices;
}

const noSubscription = () => () => undefined;

/** The browser's voices, kept in step as it loads them; none while `enabled` is off, so nothing is asked of it then. */
export function useVoices(enabled: boolean): readonly SpeechSynthesisVoice[] {
  return useSyncExternalStore(
    enabled ? subscribeVoices : noSubscription,
    enabled ? readVoices : () => NO_VOICES,
    () => NO_VOICES,
  );
}

/** Reads `text` with the chosen on-device voice for the language; says nothing when there is none. */
export function say(
  text: string,
  settings: Pick<Settings, 'readAloudVoice' | 'readAloudRate'>,
  language: Language,
): void {
  if (!speechSupported()) return;
  const synthesis = window.speechSynthesis;
  const voice = pickVoice(
    synthesis.getVoices(),
    language,
    settings.readAloudVoice,
  );
  if (!voice) return;
  // One result at a time: what is still being read of an earlier roll gives way.
  synthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang;
  utterance.rate = settings.readAloudRate;
  synthesis.speak(utterance);
}

/**
 * Reading results aloud, when switched on in Settings. `speak(roll)` reads a roll (never a hidden one); `stop()` silences
 * what is still being read, called as a new roll starts. Both use the settings and language of the latest render, as a
 * roll is read only once its 3D dice have landed.
 */
export function useReadAloud() {
  const { t, tCount, locale, language } = useI18n();
  const { settings } = useAppState();
  // Asking for the voices early lets a browser that loads them lazily have them ready by the first roll.
  useVoices(settings.readAloud);
  const latest = useRef({ settings, language, words: { t, tCount, locale } });
  useLayoutEffect(() => {
    latest.current = { settings, language, words: { t, tCount, locale } };
  });

  const speak = useCallback((roll: RollRecord) => {
    const { settings, language, words } = latest.current;
    if (!settings.readAloud || roll.hidden) return;
    const text = rollPhrase(spoken(roll), words, {
      dice: settings.readAloudDice,
    });
    if (text) say(text, settings, language);
  }, []);

  const stop = useCallback(() => {
    if (latest.current.settings.readAloud && speechSupported())
      window.speechSynthesis.cancel();
  }, []);

  return useMemo(() => ({ speak, stop }), [speak, stop]);
}

/** What is read of a roll; its odds are worked out only for a roll that is shown. */
function spoken(roll: RollRecord) {
  return {
    hidden: roll.hidden,
    // A die taken away (the d4 of 1d20-1d4) is read as minus its face, so the faces add up to the total.
    faces: signedFaces(roll),
    modifier: poolModifier(roll.pool),
    odds: cachedRollOdds(roll),
  };
}

'use client';

import { useSyncExternalStore } from 'react';

import {
  DEFAULT_EFFECT,
  LOOK_ATTRIBUTES,
  lookOf,
  resolveEffect,
  type EffectId,
} from '@/effects/registry';

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: [...LOOK_ATTRIBUTES],
  });
  return () => observer.disconnect();
}

const read = (): EffectId => resolveEffect(lookOf(document.documentElement));

/** The firing effect for the active theme or skin, as `<html>` declares it; follows a theme switch live. */
export function useEffectId(): EffectId {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_EFFECT);
}

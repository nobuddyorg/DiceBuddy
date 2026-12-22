'use client';

import { useRouter } from 'next/navigation';

import { useAppState } from '@/state/AppState';
import { oneOf } from '@/state/collection';
import type { NamedDieRecord } from '@/storage/schema';

/** Puts one of a named die on the Roll page and goes there. */
export function useRollDie(): (die: NamedDieRecord) => void {
  const app = useAppState();
  const router = useRouter();
  return (die) => {
    app.updateSettings({ lastPool: oneOf(die) });
    router.push('/');
  };
}

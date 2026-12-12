'use client';

import { useEffect, useRef, useState } from 'react';

import type { Face } from '@/engine/dice';
import { buzz, playTick, tickFrequency } from '@/feedback/tick';
import { prefersReducedMotion } from '@/feedback/sound';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber } from '@/lib/format';
import { useAppState } from '@/state/AppState';

import { Switch } from '../ui/Switch';
import { secondaryButton } from '../ui/classes';

/** How long typed digits wait for another before they count as a face (d10 to d20 have two-digit faces). */
const KEY_PAUSE = 650;

/**
 * Big face buttons with their counts, undo, and a rapid mode for testing a real die: the pad docks above the thumb,
 * every entry ticks and buzzes, and the keyboard enters faces by their labels.
 */
export function EntryPad({
  faces,
  counts,
  recent,
  canUndo,
  onEnter,
  onUndo,
  rapid,
  onRapid,
  status,
}: {
  faces: readonly Face[];
  counts: readonly number[];
  /** The last few entries, newest last. */
  recent: readonly number[];
  canUndo: boolean;
  onEnter: (faceIndex: number) => void;
  onUndo: () => void;
  rapid: boolean;
  onRapid: (rapid: boolean) => void;
  /** Shown docked with the pad in rapid mode: the live verdict in brief. */
  status: React.ReactNode;
}) {
  const { t, locale, tCount } = useI18n();
  const { settings } = useAppState();
  const padRef = useRef<HTMLDivElement>(null);
  const buffer = useRef('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [typed, setTyped] = useState('');
  const rolls = counts.reduce((sum, count) => sum + count, 0);
  const expected = rolls / faces.length;
  const top = Math.max(1, ...counts, expected);
  const labels = faces.map(String);
  const columns =
    faces.length <= 4 ? 2 : faces.length <= 6 ? 3 : faces.length <= 12 ? 4 : 5;

  const feedback = (faceIndex: number | undefined) => {
    if (!rapid) return;
    if (settings.sound)
      playTick(
        faceIndex === undefined ? 330 : tickFrequency(faceIndex, faces.length),
        faceIndex === undefined,
      );
    if (settings.vibration && !prefersReducedMotion())
      buzz(faceIndex === undefined ? [8, 40, 8] : 12);
  };
  const enter = (faceIndex: number) => {
    feedback(faceIndex);
    onEnter(faceIndex);
  };
  const undo = () => {
    if (!canUndo) return;
    feedback(undefined);
    onUndo();
  };

  useEffect(() => {
    if (rapid) padRef.current?.focus({ preventScroll: true });
  }, [rapid]);
  useEffect(() => () => clearTimeout(timer.current), []);

  // Typed face labels are kept until they name one face, a key ends them, or a pause does.
  const clearTyped = () => {
    clearTimeout(timer.current);
    buffer.current = '';
    setTyped('');
  };
  const commit = (text: string) => {
    clearTyped();
    const index = labels.indexOf(text);
    if (index >= 0) enter(index);
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Backspace' || event.key === 'z' || event.key === 'u') {
      event.preventDefault();
      clearTyped();
      undo();
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      if (buffer.current) {
        event.preventDefault();
        commit(buffer.current);
      }
      return;
    }
    if (
      event.key.length !== 1 ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return;
    const next = buffer.current + event.key;
    if (!labels.some((label) => label.startsWith(next))) return;
    event.preventDefault();
    buffer.current = next;
    setTyped(next);
    clearTimeout(timer.current);
    // Unambiguous: no other face label continues it.
    if (
      labels.filter((label) => label.startsWith(next)).length === 1 &&
      labels.includes(next)
    )
      commit(next);
    else timer.current = setTimeout(() => commit(buffer.current), KEY_PAUSE);
  };

  const pad = (
    <div
      ref={padRef}
      tabIndex={-1}
      role="toolbar"
      aria-label={t('bench.tap')}
      aria-describedby="lab-pad-keys"
      onKeyDown={onKeyDown}
      className="space-y-3 outline-none"
      data-testid="lab-pad"
    >
      <div
        className="grid gap-2"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {faces.map((face, index) => {
          const share = counts[index] / top;
          return (
            <button
              key={index}
              type="button"
              className={`relative flex flex-col items-center justify-center overflow-hidden rounded-xl border border-control-border bg-card font-semibold tabular shadow-sm hover:bg-muted active:scale-[0.97] active:bg-muted ${
                faces.length <= 6
                  ? 'min-h-20 text-3xl'
                  : faces.length <= 12
                    ? 'min-h-16 text-2xl'
                    : 'min-h-14 text-xl'
              }`}
              onClick={() => enter(index)}
              aria-label={tCount('lab.enterFace', counts[index], {
                face: String(face),
              })}
              data-testid={`bench-face-${String(face)}`}
            >
              <span className="relative z-10">{String(face)}</span>
              <span
                className="relative z-10 text-xs font-medium text-muted-foreground"
                data-testid={`lab-count-${index}`}
              >
                {formatNumber(counts[index], locale)}
              </span>
              <span
                className="absolute inset-x-0 bottom-0 h-1 origin-left bg-accent/70"
                style={{ transform: `scaleX(${share})` }}
                aria-hidden="true"
              />
              {rolls > 0 && (
                <span
                  className="absolute bottom-0 h-2 w-0.5 bg-foreground/60"
                  style={{ left: `${(expected / top) * 100}%` }}
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className={`${secondaryButton} min-h-12 shrink-0`}
          onClick={undo}
          disabled={!canUndo}
          data-testid="lab-undo"
        >
          ↶ {t('lab.undo')}
        </button>
        <p
          className="min-w-0 flex-1 truncate text-right text-sm text-muted-foreground tabular"
          data-testid="lab-recent"
          aria-live="off"
        >
          {recent.length > 0
            ? `${t('lab.recent')} ${recent.map((i) => String(faces[i])).join(' · ')}`
            : t('lab.noEntries')}
          {typed && (
            <span className="ml-2 rounded bg-muted px-1.5 font-semibold text-foreground">
              {typed}…
            </span>
          )}
        </p>
      </div>
      <p id="lab-pad-keys" className="sr-only">
        {t('lab.keys')}
      </p>
    </div>
  );

  return (
    <div className="space-y-3">
      <Switch
        label={t('lab.rapid')}
        description={t('lab.rapidHelp')}
        checked={rapid}
        onChange={onRapid}
        testId="lab-rapid"
      />
      {rapid ? (
        <>
          <p className="text-sm text-muted-foreground">
            {t('lab.rapidDocked')}
          </p>
          <div
            className="fixed inset-x-0 bottom-[calc(4.6rem+env(safe-area-inset-bottom))] z-30 px-2 fade-up"
            data-testid="lab-dock"
          >
            <div className="mx-auto max-w-3xl space-y-3 rounded-2xl border border-border bg-card/95 p-3 shadow-2xl shadow-black/30 backdrop-blur-md reduce-transparency:bg-card reduce-transparency:backdrop-blur-none">
              {status}
              {pad}
            </div>
          </div>
        </>
      ) : (
        pad
      )}
    </div>
  );
}

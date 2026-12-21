'use client';

import { useState } from 'react';

import { expandPool, poolSigns, type Pool } from '@/engine/dice';
import { dieNotation } from '@/engine/notation';
import type { DieResult } from '@/engine/random';
import { useI18n } from '@/i18n/useI18n';

import { chipButton, input, primaryButton } from '../ui/classes';

/** The distinct faces of a die with the first index each sits at: a physical [1,1,2] die shows "1" or "2", not "the second 1". */
export function distinctFaces(
  faces: readonly (number | string)[],
): { face: number | string; index: number }[] {
  const seen = new Map<string, number>();
  faces.forEach((face, index) => {
    if (!seen.has(String(face))) seen.set(String(face), index);
  });
  return [...seen.entries()].map(([, index]) => ({
    face: faces[index],
    index,
  }));
}

/** Enter what physical dice show: for each die of the pool tap its face, then save the roll. */
export function ManualEntry({
  pool,
  onSave,
}: {
  pool: Pool;
  onSave: (results: DieResult[]) => void;
}) {
  const { t } = useI18n();
  const dice = expandPool(pool);
  // A die taken away (the d4 of 1d20-1d4) is entered as it fell, and named with its minus sign.
  const signs = poolSigns(pool);
  const [picked, setPicked] = useState<(number | undefined)[]>(() =>
    dice.map(() => undefined),
  );
  const complete =
    picked.length === dice.length &&
    picked.every((index) => index !== undefined);
  const pick = (position: number, faceIndex: number) =>
    setPicked((list) =>
      dice.map((_, i) => (i === position ? faceIndex : list[i])),
    );

  return (
    <div className="space-y-3" data-testid="manual-entry">
      <p className="text-sm text-muted-foreground">{t('manual.help')}</p>
      <ol className="space-y-3">
        {dice.map((die, position) => {
          const options = distinctFaces(die.faces);
          const label = t('manual.die', {
            number: position + 1,
            die: `${signs[position] === -1 ? '−' : ''}${dieNotation(die)}`,
          });
          return (
            <li key={position}>
              <fieldset>
                <legend className="mb-1 text-sm font-semibold">{label}</legend>
                {options.length > 24 ? (
                  <select
                    className={input}
                    aria-label={label}
                    value={picked[position] ?? ''}
                    onChange={(event) =>
                      pick(position, Number(event.target.value))
                    }
                    data-testid={`manual-select-${position}`}
                  >
                    <option value="">–</option>
                    {options.map((option) => (
                      <option key={option.index} value={option.index}>
                        {String(option.face)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {options.map((option) => (
                      <button
                        key={option.index}
                        type="button"
                        className={chipButton}
                        aria-pressed={picked[position] === option.index}
                        onClick={() => pick(position, option.index)}
                        data-testid={`manual-face-${position}-${String(option.face)}`}
                      >
                        {String(option.face)}
                      </button>
                    ))}
                  </div>
                )}
              </fieldset>
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        className={`${primaryButton} w-full`}
        disabled={!complete}
        onClick={() => {
          onSave(
            dice.map((die, i) => ({
              die,
              faceIndex: picked[i] as number,
              face: die.faces[picked[i] as number],
            })),
          );
          setPicked(dice.map(() => undefined));
        }}
        data-testid="manual-save"
      >
        {t('manual.save')}
      </button>
    </div>
  );
}

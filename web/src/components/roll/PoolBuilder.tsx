'use client';

import Link from 'next/link';
import { useId, useState } from 'react';

import {
  customDie,
  diceCount,
  formatModifier,
  MAX_DICE,
  MAX_FACES,
  normalizePool,
  poolModifier,
  standardDie,
  withModifier,
  type Die,
  type Pool,
} from '@/engine/dice';
import {
  dieNotation,
  formatPool,
  parseFace,
  type NotationError,
  type ParseResult,
} from '@/engine/notation';
import { useI18n } from '@/i18n/useI18n';
import { useAppState } from '@/state/AppState';
import { namedDie } from '@/state/collection';

import {
  chipButton,
  inlineButton,
  inlineForm,
  inlineInput,
  input,
  primaryButton,
  quietButton,
} from '../ui/classes';
import { Dialog } from '../ui/Dialog';
import { NumberField } from '../ui/NumberField';

export const QUICK_SIDES = [4, 6, 8, 10, 12, 20, 100];

/** The error message for a notation, with the position it was found at. */
export function useNotationMessage() {
  const { t } = useI18n();
  return (error: NotationError) =>
    t(`notation.${error.code}`, {
      position: error.position + 1,
      text: error.text,
    });
}

/** The pool with more dice; its modifier stays. */
export function addDie(pool: Pool, die: Die, count = 1): Pool {
  return normalizePool({ ...pool, entries: [...pool.entries, { die, count }] });
}

/** Puts a pool together: editable notation, tap-to-add buttons, custom dice, named dice and favourites. */
export function PoolBuilder({
  notation,
  onChange,
  showFavourites,
  testId = 'pool-builder',
  label,
}: {
  notation: string;
  onChange: (notation: string, result: ParseResult) => void;
  showFavourites?: boolean;
  testId?: string;
  label?: string;
}) {
  const { t, tCount } = useI18n();
  const app = useAppState();
  const message = useNotationMessage();
  const inputId = useId();
  const [text, setText] = useState(notation);
  const [customOpen, setCustomOpen] = useState(false);
  // Follows the notation when it changes from outside (a favourite picked, the Calculator's pool switched).
  const [followed, setFollowed] = useState(notation);
  if (followed !== notation) {
    setFollowed(notation);
    setText(notation);
  }

  const parsed = app.parse(text);
  const pool = parsed.ok ? parsed.pool : { entries: [] };
  const update = (next: string) => {
    setText(next);
    onChange(next, app.parse(next));
  };
  const setPool = (next: Pool) => update(formatPool(next));
  // A tapped die joins the pool; while the text does not read as one (a typo half way), it goes on the end of what was
  // typed instead, which is kept rather than replaced by the one die.
  const add = (die: Die) => {
    const typed = text.trim();
    if (parsed.ok || typed === '') setPool(addDie(pool, die));
    else update(`${typed}+1${dieNotation(die)}`);
  };
  const full = diceCount(pool) >= MAX_DICE;
  // Named dice are the dice workshop's: with it off they are not offered, though notation that names one still rolls.
  const usableNamed = app.settings.features.diceWorkshop
    ? app.namedDice.filter((die) => !die.jailed)
    : [];

  return (
    <div className="space-y-3" data-testid={testId}>
      <div>
        <label htmlFor={inputId} className="text-sm font-semibold">
          {label ?? t('builder.notation')}
        </label>
        <input
          id={inputId}
          className={`${input} mt-1 font-mono`}
          value={text}
          onChange={(event) => update(event.target.value)}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={!parsed.ok}
          aria-describedby={`${inputId}-message`}
          data-testid={`${testId}-input`}
        />
        <p
          id={`${inputId}-message`}
          className={`mt-1 text-sm ${parsed.ok ? 'text-muted-foreground' : 'text-danger'}`}
          role={parsed.ok ? undefined : 'alert'}
          data-testid={`${testId}-message`}
        >
          {parsed.ok
            ? tCount('builder.diceCount', diceCount(pool))
            : message(parsed.error)}
        </p>
      </div>

      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label={t('builder.addDice')}
      >
        {QUICK_SIDES.map((sides) => (
          <button
            key={sides}
            type="button"
            className={chipButton}
            disabled={full}
            onClick={() => add(standardDie(sides))}
            aria-label={t('builder.addDie', { die: `d${sides}` })}
            data-testid={`${testId}-add-d${sides}`}
          >
            +d{sides}
          </button>
        ))}
        {usableNamed.map((record) => (
          <button
            key={record.id}
            type="button"
            className={`${chipButton} [overflow-wrap:anywhere]`}
            disabled={full}
            onClick={() => add(namedDie(record))}
            aria-label={t('builder.addDie', { die: record.name })}
          >
            <span
              className="mr-1 inline-block h-3 w-3 rounded-full border border-control-border"
              style={{ background: record.colour }}
              aria-hidden="true"
            />
            +{record.name}
          </button>
        ))}
        <button
          type="button"
          className={chipButton}
          onClick={() => setCustomOpen(true)}
          disabled={full}
          data-testid={`${testId}-custom`}
        >
          {t('builder.custom')}
        </button>
      </div>

      {pool.entries.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={t('builder.inPool')}>
          {pool.entries.map((entry) => (
            <li
              key={`${entry.negative ? '-' : ''}${entry.die.id}`}
              className="flex items-center gap-1 rounded-lg border border-border bg-muted pl-3"
            >
              {/* Dice taken away (1d20-1d4) carry their minus sign. */}
              <span className="font-mono text-sm font-semibold">
                {entry.negative ? '−' : ''}
                {entry.count}
                {dieNotation(entry.die)}
              </span>
              <button
                type="button"
                className={`${quietButton} min-w-11 px-2`}
                aria-label={t('builder.removeDie', {
                  die: `${entry.negative ? '−' : ''}${dieNotation(entry.die)}`,
                })}
                onClick={() =>
                  setPool(
                    normalizePool({
                      ...pool,
                      entries: pool.entries.map((e) =>
                        e === entry ? { ...e, count: e.count - 1 } : e,
                      ),
                    }),
                  )
                }
              >
                −
              </button>
            </li>
          ))}
          {poolModifier(pool) !== 0 && (
            <li
              className="flex items-center gap-1 rounded-lg border border-border bg-muted pl-3"
              data-testid={`${testId}-modifier`}
            >
              <span className="font-mono text-sm font-semibold">
                {formatModifier(poolModifier(pool))}
              </span>
              <button
                type="button"
                className={`${quietButton} min-w-11 px-2`}
                aria-label={t('builder.removeModifier', {
                  modifier: formatModifier(poolModifier(pool)),
                })}
                onClick={() => setPool(withModifier(pool, 0))}
              >
                −
              </button>
            </li>
          )}
          <li>
            <button
              type="button"
              className={`${quietButton} text-muted-foreground`}
              onClick={() => update('')}
              data-testid={`${testId}-clear`}
            >
              {t('builder.clear')}
            </button>
          </li>
        </ul>
      )}

      {showFavourites && (
        <Favourites
          notation={parsed.ok ? formatPool(pool) : undefined}
          onPick={update}
        />
      )}

      <CustomDieDialog
        open={customOpen}
        onClose={() => setCustomOpen(false)}
        onAdd={(die, count) => setPool(addDie(pool, die, count))}
      />
    </div>
  );
}

export function CustomDieDialog({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (die: Die, count: number) => void;
}) {
  const { t } = useI18n();
  const [faces, setFaces] = useState('★, ★, ☐, ☐, ☐, ☐');
  const [count, setCount] = useState(1);
  const facesId = useId();
  let die: Die | undefined;
  let problem = '';
  try {
    const list = faces.split(',').map((face) => parseFace(face));
    // As the notation reads a custom die: 2 to MAX_FACES faces, each a face parseFace takes.
    if (list.length < 2 || list.length > MAX_FACES)
      throw new RangeError('faces');
    die = customDie(list);
  } catch {
    problem = t('builder.customProblem');
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('builder.customTitle')}
      testId="custom-die-dialog"
    >
      <p>{t('builder.customHelp')}</p>
      <label htmlFor={facesId} className="block text-sm font-semibold">
        {t('builder.faces')}
      </label>
      <input
        id={facesId}
        className={input}
        value={faces}
        onChange={(event) => setFaces(event.target.value)}
        data-testid="custom-die-faces"
      />
      {problem && (
        <p className="text-danger" role="alert">
          {problem}
        </p>
      )}
      <label className="block text-sm font-semibold">
        {t('builder.count')}
        <NumberField
          min={1}
          max={MAX_DICE}
          className={`${input} mt-1`}
          value={count}
          onChange={setCount}
        />
      </label>
      <button
        type="button"
        className={primaryButton}
        disabled={!die}
        onClick={() => {
          if (die) onAdd(die, count);
          onClose();
        }}
        data-testid="custom-die-add"
      >
        {t('builder.addCustom')}
      </button>
      <p>
        <Link
          href="/dice/#forge"
          className="inline-flex min-h-11 items-center font-semibold text-accent underline"
          data-testid="custom-die-forge"
        >
          {t('forge.link')}
        </Link>
      </p>
    </Dialog>
  );
}

export function Favourites({
  notation,
  onPick,
}: {
  notation: string | undefined;
  onPick: (notation: string) => void;
}) {
  const { t } = useI18n();
  const app = useAppState();
  const [name, setName] = useState('');
  const nameId = useId();
  return (
    <div
      className="space-y-2 border-t border-border pt-3"
      data-testid="favourites"
    >
      <h3 className="text-sm font-semibold">{t('builder.favourites')}</h3>
      {app.savedPools.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('builder.noFavourites')}
        </p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {app.savedPools.map((saved) => (
            <li
              key={saved.id}
              className="flex items-center rounded-lg border border-control-border"
            >
              <button
                type="button"
                // A favourite's name is typed by someone: it may be one long word and breaks anywhere to fit.
                className={`${quietButton} rounded-r-none [overflow-wrap:anywhere]`}
                onClick={() => onPick(saved.notation)}
                data-testid="favourite"
              >
                {saved.name}{' '}
                <span className="font-mono text-muted-foreground">
                  {saved.notation}
                </span>
              </button>
              <button
                type="button"
                className={`${quietButton} min-w-11 rounded-l-none px-2`}
                aria-label={t('builder.deleteFavourite', { name: saved.name })}
                onClick={() => void app.deletePool(saved.id)}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className={inlineForm}
        onSubmit={(event) => {
          event.preventDefault();
          if (!notation || !name.trim()) return;
          void app.savePool(name.trim(), notation);
          setName('');
        }}
      >
        <label htmlFor={nameId} className="sr-only">
          {t('builder.favouriteName')}
        </label>
        <input
          id={nameId}
          className={inlineInput}
          placeholder={t('builder.favouriteName')}
          value={name}
          onChange={(event) => setName(event.target.value)}
          data-testid="favourite-name"
        />
        <button
          type="submit"
          className={inlineButton}
          disabled={!notation || !name.trim()}
          data-testid="favourite-save"
        >
          {t('builder.saveFavourite')}
        </button>
      </form>
    </div>
  );
}

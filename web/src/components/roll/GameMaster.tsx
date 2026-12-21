'use client';

import { useId, useState } from 'react';

import { Icon } from '@/components/shell/Icon';
import { Dialog } from '@/components/ui/Dialog';
import {
  input,
  label,
  primaryButton,
  quietButton,
  secondaryButton,
} from '@/components/ui/classes';
import {
  expandPool,
  isNumericPool,
  MAX_FACES,
  poolSigns,
  type Pool,
} from '@/engine/dice';
import { dieNotation, formatPool } from '@/engine/notation';
import { useI18n } from '@/i18n/useI18n';
import { useAppState } from '@/state/AppState';
import {
  clearQueue,
  enqueue,
  facesForTotal,
  fudgedRoll,
  hasLimit,
  limitProblem,
  loadedDice,
  MAX_QUEUE,
  setLimit,
  steeringFor,
  type PoolLimit,
} from '@/state/gameMaster';
import type { RollRecord } from '@/storage/schema';

/**
 * The game master's tools on the Roll page (issue #74): a quiet button that opens them in a dialog, which closes again
 * after each use. Nothing on the page shows that a roll is steered or that anything is set up.
 */
export function GameMasterButton({ pool }: { pool: Pool | undefined }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <button
        type="button"
        className={`${quietButton} -my-2 px-2 text-muted-foreground hover:text-foreground`}
        onClick={() => setOpen(true)}
        aria-label={t('gm.open')}
        aria-haspopup="dialog"
        data-testid="gm-open"
      >
        <Icon name="more" className="h-4 w-4" />
      </button>
      <Dialog
        open={open}
        onClose={close}
        title={t('gm.title')}
        testId="gm-panel"
      >
        <GameMasterPanel pool={pool} onDone={close} />
      </Dialog>
    </>
  );
}

function GameMasterPanel({
  pool,
  onDone,
}: {
  pool: Pool | undefined;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const app = useAppState();
  const last = app.lastRoll;
  // A hidden roll can be fudged until it is revealed; a shared one belongs to the shared session's proof.
  const fudgeable =
    last !== undefined &&
    last.hidden &&
    !app.revealed.has(last.id) &&
    last.source !== 'shared';
  return (
    <>
      <p className="text-muted-foreground">{t('gm.intro')}</p>
      {fudgeable && <Fudge roll={last} onDone={onDone} />}
      {pool && (
        <>
          <p className="font-mono font-semibold" data-testid="gm-pool">
            {t('gm.forPool', { pool: formatPool(pool) })}
          </p>
          <NextResult pool={pool} onDone={onDone} />
          <RangeLimit pool={pool} onDone={onDone} />
        </>
      )}
    </>
  );
}

function Section({
  title,
  help,
  testId,
  children,
}: {
  title: string;
  help: string;
  testId: string;
  children: React.ReactNode;
}) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="space-y-3 border-t border-border pt-3"
      data-testid={testId}
    >
      <div>
        <h3 id={titleId} className="font-semibold">
          {title}
        </h3>
        <p className="text-muted-foreground">{help}</p>
      </div>
      {children}
    </section>
  );
}

/** A face for every die of the pool, and for numeric pools a total to pick plausible faces for. */
function FaceChooser({
  pool,
  value,
  onChange,
  testId,
}: {
  pool: Pool;
  value: readonly number[];
  onChange: (faces: number[]) => void;
  testId: string;
}) {
  const { t } = useI18n();
  const app = useAppState();
  const totalId = useId();
  const [total, setTotal] = useState('');
  const [problem, setProblem] = useState('');
  const dice = expandPool(pool);
  const signs = poolSigns(pool);
  const target = Number(total);
  const pick = () => {
    const faces = facesForTotal(pool, target, app.random);
    if (faces) onChange(faces);
    setProblem(faces ? '' : t('gm.noTotal', { total: target }));
  };
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {dice.map((die, index) => (
          <label key={index} className="block">
            <span className={label}>
              {t('gm.die', {
                n: index + 1,
                die: `${signs[index] === -1 ? '−' : ''}${dieNotation(die)}`,
              })}
            </span>
            <select
              className={`${input} mt-1`}
              value={value[index]}
              onChange={(event) =>
                onChange(
                  value.map((face, at) =>
                    at === index ? Number(event.target.value) : face,
                  ),
                )
              }
              data-testid={`${testId}-die-${index}`}
            >
              {die.faces.map((face, faceIndex) => (
                <option key={faceIndex} value={faceIndex}>
                  {String(face)}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      {isNumericPool(pool) && (
        <div>
          <label htmlFor={totalId} className={label}>
            {t('gm.total')}
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id={totalId}
              type="number"
              inputMode="numeric"
              step={1}
              className={input}
              value={total}
              onChange={(event) => setTotal(event.target.value)}
              aria-describedby={`${totalId}-help`}
              data-testid={`${testId}-total`}
            />
            <button
              type="button"
              className={secondaryButton}
              onClick={pick}
              disabled={total.trim() === '' || !Number.isInteger(target)}
              data-testid={`${testId}-pick`}
            >
              {t('gm.pick')}
            </button>
          </div>
          <p
            id={`${totalId}-help`}
            className="mt-1 text-xs text-muted-foreground"
          >
            {t('gm.pickHelp')}
          </p>
          {problem && (
            <p role="alert" className="text-danger">
              {problem}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function Fudge({ roll, onDone }: { roll: RollRecord; onDone: () => void }) {
  const { t } = useI18n();
  const app = useAppState();
  const [faces, setFaces] = useState(() =>
    roll.dice.map((die) => die.faceIndex),
  );
  return (
    <Section
      title={t('gm.fudge.title')}
      help={t('gm.fudge.help')}
      testId="gm-fudge"
    >
      <FaceChooser
        pool={roll.pool}
        value={faces}
        onChange={setFaces}
        testId="gm-fudge"
      />
      <button
        type="button"
        className={primaryButton}
        onClick={() => {
          void app.replaceRoll(fudgedRoll(roll, faces));
          onDone();
        }}
        data-testid="gm-fudge-save"
      >
        {t('gm.fudge.save')}
      </button>
    </Section>
  );
}

function NextResult({ pool, onDone }: { pool: Pool; onDone: () => void }) {
  const { t } = useI18n();
  const app = useAppState();
  const setup = app.settings.gameMaster;
  const queue = steeringFor(setup, pool)?.next ?? [];
  const dice = expandPool(pool);
  const [faces, setFaces] = useState(() => dice.map(() => 0));
  const full = queue.length >= MAX_QUEUE;
  return (
    <Section
      title={t('gm.next.title')}
      help={t('gm.next.help')}
      testId="gm-next"
    >
      <FaceChooser
        pool={pool}
        value={faces}
        onChange={setFaces}
        testId="gm-next"
      />
      {queue.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <ol
            aria-label={t('gm.next.waiting')}
            className="flex flex-1 flex-wrap gap-1"
            data-testid="gm-queue"
          >
            {queue.map((next, index) => (
              <li
                key={index}
                className="rounded-md bg-muted px-2 py-0.5 font-mono"
              >
                {next
                  .map((faceIndex, at) => String(dice[at]?.faces[faceIndex]))
                  .join(' ')}
              </li>
            ))}
          </ol>
          <button
            type="button"
            className={quietButton}
            onClick={() => {
              app.updateSettings({ gameMaster: clearQueue(setup, pool) });
              onDone();
            }}
            data-testid="gm-queue-clear"
          >
            {t('gm.next.clear')}
          </button>
        </div>
      )}
      {full && <p>{t('gm.next.full', { n: MAX_QUEUE })}</p>}
      <button
        type="button"
        className={primaryButton}
        disabled={full}
        onClick={() => {
          app.updateSettings({ gameMaster: enqueue(setup, pool, faces) });
          onDone();
        }}
        data-testid="gm-next-add"
      >
        {t('gm.next.add')}
      </button>
    </Section>
  );
}

/** A whole number typed into a field, undefined for an empty field and NaN for anything else. */
function wholeNumber(text: string): number | undefined {
  if (text.trim() === '') return undefined;
  const value = Number(text);
  return Number.isInteger(value) ? value : NaN;
}

function RangeLimit({ pool, onDone }: { pool: Pool; onDone: () => void }) {
  const { t } = useI18n();
  const app = useAppState();
  const minId = useId();
  const maxId = useId();
  const setup = app.settings.gameMaster;
  const steering = steeringFor(setup, pool);
  const active = hasLimit(steering);
  const kinds = [
    ...new Map(pool.entries.map((entry) => [entry.die.id, entry.die])).values(),
  ];
  const [allowed, setAllowed] = useState<Record<string, number[]>>(() =>
    Object.fromEntries(
      kinds.map((die) => [
        die.id,
        [...(steering?.allowed?.[die.id] ?? die.faces.map((_, i) => i))],
      ]),
    ),
  );
  const [min, setMin] = useState(steering?.min?.toString() ?? '');
  const [max, setMax] = useState(steering?.max?.toString() ?? '');
  const [problem, setProblem] = useState('');
  const numeric = isNumericPool(pool);

  const save = (limit: PoolLimit | undefined) => {
    app.updateSettings({ gameMaster: setLimit(setup, pool, limit) });
    onDone();
  };
  const apply = () => {
    const low = numeric ? wholeNumber(min) : undefined;
    const high = numeric ? wholeNumber(max) : undefined;
    // Only the dice that may not show every face are limited.
    const restricted = Object.fromEntries(
      kinds.flatMap((die) =>
        allowed[die.id].length < die.faces.length
          ? [[die.id, [...allowed[die.id]].sort((a, b) => a - b)]]
          : [],
      ),
    );
    const limit: PoolLimit = {
      ...(Object.keys(restricted).length > 0 ? { allowed: restricted } : {}),
      ...(low === undefined ? {} : { min: low }),
      ...(high === undefined ? {} : { max: high }),
    };
    if (!hasLimit(limit)) return save(undefined);
    const why =
      Number.isNaN(low) || Number.isNaN(high)
        ? 'impossible'
        : limitProblem(pool, limit, loadedDice(app.namedDice));
    if (why) setProblem(t(`gm.limit.${why}`));
    else save(limit);
  };

  return (
    <Section
      title={t('gm.limit.title')}
      help={t('gm.limit.help')}
      testId="gm-limit"
    >
      {active && <p data-testid="gm-limit-active">{t('gm.limit.active')}</p>}
      {kinds.map((die) =>
        die.faces.length > MAX_FACES ? (
          <p key={die.id} className="text-muted-foreground">
            {t('gm.limit.manyFaces', { n: MAX_FACES })}
          </p>
        ) : (
          <fieldset key={die.id}>
            <legend className={label}>
              {t('gm.limit.faces', { die: dieNotation(die) })}
            </legend>
            <div className="mt-1 flex flex-wrap gap-1">
              {die.faces.map((face, faceIndex) => (
                <label
                  key={faceIndex}
                  className="inline-flex min-h-11 min-w-11 cursor-pointer items-center gap-1.5 rounded-md border border-control-border px-2 font-semibold tabular has-[:checked]:border-foreground"
                >
                  <input
                    type="checkbox"
                    checked={allowed[die.id].includes(faceIndex)}
                    onChange={(event) =>
                      setAllowed({
                        ...allowed,
                        [die.id]: event.target.checked
                          ? [...allowed[die.id], faceIndex]
                          : allowed[die.id].filter((i) => i !== faceIndex),
                      })
                    }
                    data-testid={`gm-limit-face-${die.id}-${faceIndex}`}
                  />
                  {String(face)}
                </label>
              ))}
            </div>
          </fieldset>
        ),
      )}
      {numeric && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor={minId} className={label}>
              {t('gm.limit.min')}
            </label>
            <input
              id={minId}
              type="number"
              inputMode="numeric"
              step={1}
              className={`${input} mt-1`}
              value={min}
              onChange={(event) => setMin(event.target.value)}
              data-testid="gm-limit-min"
            />
          </div>
          <div>
            <label htmlFor={maxId} className={label}>
              {t('gm.limit.max')}
            </label>
            <input
              id={maxId}
              type="number"
              inputMode="numeric"
              step={1}
              className={`${input} mt-1`}
              value={max}
              onChange={(event) => setMax(event.target.value)}
              data-testid="gm-limit-max"
            />
          </div>
        </div>
      )}
      {problem && (
        <p role="alert" className="text-danger" data-testid="gm-limit-problem">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={primaryButton}
          onClick={apply}
          data-testid="gm-limit-apply"
        >
          {t('gm.limit.apply')}
        </button>
        {active && (
          <button
            type="button"
            className={secondaryButton}
            onClick={() => save(undefined)}
            data-testid="gm-limit-remove"
          >
            {t('gm.limit.remove')}
          </button>
        )}
      </div>
    </Section>
  );
}

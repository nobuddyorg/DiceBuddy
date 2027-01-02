'use client';

import { useMemo, useState } from 'react';

import { useI18n } from '@/i18n/useI18n';
import { formatPercent } from '@/lib/format';
import { useAppState } from '@/state/AppState';
import {
  collectionGroups,
  luckiestDie,
  mostTestedSet,
  trackRecord,
  type TrackRecord,
} from '@/state/collection';
import { useAllRolls } from '@/state/useAllRolls';
import type { DiceSetRecord, NamedDieRecord } from '@/storage/schema';

import { Card } from '../ui/Card';
import { primaryButton, secondaryButton } from '../ui/classes';

import { NamedDieCard, SetCard } from './CollectionCards';
import { DieEditor, SetEditor } from './CollectionEditors';
import { Photo } from './Photo';

/** What is being edited: a die (perhaps new, perhaps in a set) or a set. */
type Editing =
  | {
      readonly kind: 'die';
      readonly die?: NamedDieRecord;
      readonly setId?: string;
    }
  | { readonly kind: 'set'; readonly set?: DiceSetRecord };

/**
 * Your dice collection: sets of real dice and single ones, with photos, what they are made of and where they came
 * from, and each die's record – its rolls, its luck and its fairness tests – from every roll that used it. The named
 * dice are the collection's dice; a set groups them.
 */
export function NamedDice({ onTest }: { onTest?: (dieId: string) => void }) {
  const { t } = useI18n();
  const app = useAppState();
  const { rolls } = useAllRolls();
  const [editing, setEditing] = useState<Editing>();
  const records = useMemo(
    () =>
      new Map(
        app.namedDice.map((die) => [
          die.id,
          trackRecord(die, rolls, app.sessions),
        ]),
      ),
    [app.namedDice, rolls, app.sessions],
  );
  const groups = collectionGroups(app.diceSets, app.namedDice);
  const card = (die: NamedDieRecord) => (
    <NamedDieCard
      key={die.id}
      die={die}
      rolls={rolls}
      record={records.get(die.id)}
      headingLevel={groups.sets.length > 0 ? 3 : 2}
      onEdit={() => setEditing({ kind: 'die', die })}
      onTest={onTest && (() => onTest(die.id))}
    />
  );
  const editor =
    editing?.kind === 'die' ? (
      <DieEditor
        die={editing.die}
        setId={editing.setId}
        onDone={() => setEditing(undefined)}
      />
    ) : editing?.kind === 'set' ? (
      <SetEditor set={editing.set} onDone={() => setEditing(undefined)} />
    ) : null;

  return (
    <div className="space-y-4" data-testid="named-dice">
      <Highlights groups={groups.sets} records={records} />
      {app.namedDice.length === 0 && app.diceSets.length === 0 && (
        <p className="text-muted-foreground">{t('dice.none')}</p>
      )}
      {groups.sets.map(({ set, dice }) => (
        <SetCard
          key={set.id}
          set={set}
          dice={dice}
          records={records}
          onEdit={() => setEditing({ kind: 'set', set })}
          onAddDie={() => setEditing({ kind: 'die', setId: set.id })}
        >
          {dice.map(card)}
        </SetCard>
      ))}
      {groups.sets.length > 0 && groups.singles.length > 0 && (
        <h2 className="pt-2 text-sm font-semibold text-muted-foreground uppercase tracking-wide">
          {t('collection.singles')}
        </h2>
      )}
      {groups.singles.map(card)}
      {editor ?? (
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            className={`${primaryButton} w-full`}
            onClick={() => setEditing({ kind: 'die' })}
            data-testid="die-new"
          >
            {t('dice.add')}
          </button>
          <button
            type="button"
            className={`${secondaryButton} w-full`}
            onClick={() => setEditing({ kind: 'set' })}
            data-testid="set-new"
          >
            {t('collection.addSet')}
          </button>
        </div>
      )}
    </div>
  );
}

/** "Your luckiest die" and "most tested set", once there is something to tell. */
function Highlights({
  groups,
  records,
}: {
  groups: Parameters<typeof mostTestedSet>[0];
  records: ReadonlyMap<string, TrackRecord>;
}) {
  const { t, locale, tCount } = useI18n();
  const app = useAppState();
  const luckiest = luckiestDie(app.namedDice, records);
  const tested = mostTestedSet(groups, records);
  if (!luckiest && !tested) return null;
  return (
    <Card title={t('collection.highlights')} testId="collection-highlights">
      <div className="grid gap-3 sm:grid-cols-2">
        {luckiest && (
          <div
            className="flex items-center gap-3"
            data-testid="collection-luckiest"
          >
            <Photo id={luckiest.die.id} name={luckiest.die.name} />
            <p>
              <span className="eyebrow block">{t('collection.luckiest')}</span>
              <span className="font-semibold">{luckiest.die.name}</span>{' '}
              <span className="text-sm text-muted-foreground tabular">
                {tCount('collection.luckiestFigure', luckiest.record.rolls, {
                  luck: formatPercent(luckiest.luck, locale),
                })}
              </span>
            </p>
          </div>
        )}
        {tested && (
          <div
            className="flex items-center gap-3"
            data-testid="collection-most-tested"
          >
            <Photo id={tested.set.id} name={tested.set.name} />
            <p>
              <span className="eyebrow block">
                {t('collection.mostTested')}
              </span>
              <span className="font-semibold">{tested.set.name}</span>{' '}
              <span className="text-sm text-muted-foreground tabular">
                {tCount('collection.testedFigure', tested.tested)}
              </span>
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

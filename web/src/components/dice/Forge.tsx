'use client';

import { useState } from 'react';

import { standardDie, STANDARD_SIDES, type Face } from '@/engine/dice';
import { RECIPES, twistFaces, TWISTS, type Recipe } from '@/engine/forge';
import { useI18n } from '@/i18n/useI18n';
import { newId } from '@/lib/id';
import { useAppState } from '@/state/AppState';
import { dieWithFaces, uniqueName } from '@/state/collection';
import type { NamedDieRecord } from '@/storage/schema';

import { Card } from '../ui/Card';
import { primaryButton, quietButton, secondaryButton } from '../ui/classes';
import { Segmented } from '../ui/Segmented';

import { DieEditor, nextColour, type DieTemplate } from './CollectionEditors';
import { FaceFigures, FaceTiles } from './FaceGlance';
import { useRollDie } from './useRollDie';

const RECIPE_NAMES = Object.keys(RECIPES) as Recipe[];

/**
 * The dice forge: the standard dice re-made with the same average but another risk, dice that decide or say what to
 * do, and any die of your own, face by face. What is forged is a named die of the collection, stored on the device
 * like the others, so it rolls, counts and travels with the export as they do.
 */
export function Forge({ onShowDice }: { onShowDice: () => void }) {
  const { t } = useI18n();
  const [sides, setSides] = useState('6');
  const [editing, setEditing] = useState<DieTemplate>();
  const [forged, setForged] = useState<NamedDieRecord>();
  const rollDie = useRollDie();

  if (editing)
    return (
      <DieEditor
        die={undefined}
        template={editing}
        onDone={(die) => {
          setEditing(undefined);
          setForged(die);
          window.scrollTo(0, 0);
        }}
      />
    );

  const edit = (template: DieTemplate) => {
    setEditing(template);
    window.scrollTo(0, 0);
  };
  return (
    <div className="space-y-4" data-testid="forge">
      <div role="status">
        {forged && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
            data-testid="forge-done"
          >
            <p className="min-w-0 flex-1 basis-40 [overflow-wrap:anywhere]">
              {t('forge.done', { name: forged.name })}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={primaryButton}
                onClick={() => rollDie(forged)}
                data-testid="forge-done-roll"
              >
                {t('forge.roll')}
              </button>
              <button
                type="button"
                className={secondaryButton}
                onClick={onShowDice}
              >
                {t('dice.tab.set')}
              </button>
            </div>
          </div>
        )}
      </div>

      <Card title={t('forge.ownTitle')} testId="forge-own">
        <p className="text-sm text-muted-foreground">{t('forge.ownHelp')}</p>
        <button
          type="button"
          className={`${primaryButton} mt-3 w-full sm:w-auto`}
          onClick={() => edit({ name: '', faces: standardDie(6).faces })}
          data-testid="forge-new"
        >
          {t('forge.own')}
        </button>
      </Card>

      <Card title={t('forge.twistTitle')} testId="forge-twists">
        <p className="mb-3 text-sm text-muted-foreground">
          {t('forge.twistHelp')}
        </p>
        <Segmented
          label={t('forge.base')}
          options={STANDARD_SIDES.map((value) => ({
            value: String(value),
            label: `d${value}`,
          }))}
          value={sides}
          onChange={setSides}
          testId="forge-base"
        />
        <ul className="mt-4 divide-y divide-border">
          {TWISTS.map((twist) => (
            <TemplateRow
              key={twist}
              name={`${t(`forge.twist.${twist}.name`)} d${sides}`}
              text={t(`forge.twist.${twist}.text`)}
              faces={twistFaces(twist, Number(sides))}
              onEdit={edit}
              testId={`forge-${twist}`}
            />
          ))}
        </ul>
      </Card>

      <Card title={t('forge.recipeTitle')} testId="forge-recipes">
        <p className="text-sm text-muted-foreground">{t('forge.recipeHelp')}</p>
        <ul className="mt-1 divide-y divide-border">
          {RECIPE_NAMES.map((recipe) => (
            <TemplateRow
              key={recipe}
              name={t(`forge.recipe.${recipe}.name`)}
              faces={t(`forge.recipe.${recipe}.faces`)
                .split(',')
                .map((face) => face.trim())}
              onEdit={edit}
              testId={`forge-${recipe}`}
            />
          ))}
        </ul>
      </Card>
    </div>
  );
}

/** A ready-made die: its faces, what they do, and the buttons to keep it, to roll it once kept, and to change it first. */
function TemplateRow({
  name,
  text,
  faces,
  onEdit,
  testId,
}: {
  name: string;
  text?: string;
  faces: readonly Face[];
  onEdit: (template: DieTemplate) => void;
  testId: string;
}) {
  const { t } = useI18n();
  const app = useAppState();
  const rollDie = useRollDie();
  const kept = dieWithFaces(app.namedDice, faces);
  const free = uniqueName(
    name,
    app.namedDice.map((die) => die.name),
  );
  const keep = () => {
    // The button stays in place once the die is kept, so the focus does too; a second tap must not make another.
    if (kept) return;
    void app.saveDie({
      id: `named:${newId()}`,
      name: free,
      colour: nextColour(app.namedDice.length),
      faces,
      createdAt: Date.now(),
      jailed: false,
    });
  };
  return (
    <li className="space-y-3 py-4 last:pb-0" data-testid={testId}>
      <div>
        <h3 className="font-semibold">{name}</h3>
        {text && <p className="text-sm text-muted-foreground">{text}</p>}
      </div>
      <FaceTiles faces={faces} />
      <FaceFigures name={name} faces={faces} />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={kept ? quietButton : secondaryButton}
          onClick={keep}
          aria-disabled={kept !== undefined}
          aria-label={`${t(kept ? 'forge.kept' : 'forge.keep')}: ${name}`}
          data-testid="forge-keep"
        >
          {t(kept ? 'forge.kept' : 'forge.keep')}
        </button>
        {kept && (
          <button
            type="button"
            className={secondaryButton}
            onClick={() => rollDie(kept)}
            aria-label={`${t('forge.roll')}: ${name}`}
            data-testid="forge-roll"
          >
            {t('forge.roll')}
          </button>
        )}
        <button
          type="button"
          className={quietButton}
          onClick={() => onEdit({ name: free, faces })}
          aria-label={`${t('forge.change')}: ${name}`}
          data-testid="forge-change"
        >
          {t('forge.change')}
        </button>
      </div>
    </li>
  );
}

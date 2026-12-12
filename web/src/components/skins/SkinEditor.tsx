'use client';

import { useEffect, useId, useMemo, useState } from 'react';

import { headStyle } from '@/components/shell/useAppearance';
import {
  input,
  primaryButton,
  quietButton,
  secondaryButton,
} from '@/components/ui/classes';
import { Segmented } from '@/components/ui/Segmented';
import { SOUND_PACK_IDS, type SoundPackId } from '@/feedback/packs';
import type { TranslationKey } from '@/i18n/I18nProvider';
import { useI18n } from '@/i18n/useI18n';
import { formatWholePercent } from '@/lib/format';
import {
  checkCustomSkin,
  cleanName,
  customSkinStylesheet,
  DEFAULT_SCRIM,
  FONT_IDS,
  NAME_LENGTH,
  NO_ART,
  SKIN_MATERIALS,
  SKIN_TABLES,
  toWorldSkin,
  type ArtChoice,
  type CustomSkin,
} from '@/appearance/customSkin';
import { artUrl, fontFaceRule, fontStack } from '@/appearance/skinCss';
import {
  COLOUR_PICKS,
  editColours,
  fitToImage,
  minScrim,
  SCRIM_STEPS,
  type Adjustment,
  type ColourPick,
} from '@/appearance/skinColours';
import type { Scheme } from '@/appearance/themes';
import { useTheme } from '@/appearance/useTheme';
import {
  FONT_FILES,
  SKIN_IDS,
  worldSkin,
  type CustomSkinId,
} from '@/appearance/worldSkins';

import { downscaleImage } from './image';
import { skinName } from './names';
import { SkinPreview } from './SkinPreview';

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

/** The id the draft is previewed under: never one a saved skin gets (those are hex), so the two never meet. */
const DRAFT_ID: CustomSkinId = 'my-draft';
const DRAFT_STYLE_ID = 'skin-draft';
const EDITOR_FONTS_ID = 'skin-editor-fonts';

const ART_CHOICES: readonly ArtChoice[] = [NO_ART, ...SKIN_IDS];

/** Picks the guard moved, for the warning: the four the visitor chose, not the colours that follow from them. */
function movedPicks(adjusted: readonly Adjustment[]): readonly Adjustment[] {
  return adjusted.filter((change) =>
    (COLOUR_PICKS as readonly string[]).includes(change.token),
  );
}

/**
 * The skin editor: a skin of one's own changed with a live preview. Colours per scheme (the accent, the page, the cards
 * and the text) behind a contrast guard that moves a colour to the nearest readable one and says so; the font from the
 * bundled set; a world's pattern and ornaments, or none; the dice, the table and the sound; and a background image of
 * one's own, kept on the device, under a scrim thick enough for the text. Nothing on the page changes until it is
 * saved, and then only if this is the skin that is on.
 */
export function SkinEditor({
  initial,
  initialImage,
  isNew,
  onSave,
  onCancel,
}: {
  initial: CustomSkin;
  initialImage?: Blob;
  isNew: boolean;
  onSave: (skin: CustomSkin, image: Blob | undefined) => void;
  onCancel: () => void;
}) {
  const { t, locale } = useI18n();
  const { chosen } = useTheme();
  const [draft, setDraft] = useState(initial);
  const [image, setImage] = useState(initialImage);
  const [scheme, setScheme] = useState<Scheme>(chosen);
  const [adjusted, setAdjusted] = useState<
    Partial<Record<Scheme, readonly Adjustment[]>>
  >({});
  const [problem, setProblem] = useState('');
  const [reading, setReading] = useState(false);
  const nameId = useId();
  const fileId = useId();
  const scrimId = useId();

  const minimum = minScrim(draft.schemes);
  const scrim = Math.max(draft.scrim, minimum);
  const colours = draft.schemes[scheme];
  const preview = useMemo(
    () => toWorldSkin({ ...draft, id: DRAFT_ID }),
    [draft],
  );

  // The draft's own rule, so the preview wears it exactly as the page would; every bundled font, for the font choices.
  useEffect(() => {
    headStyle(DRAFT_STYLE_ID, customSkinStylesheet([preview]));
  }, [preview]);
  useEffect(() => {
    headStyle(
      EDITOR_FONTS_ID,
      FONT_IDS.map((id) => fontFaceRule(FONT_FILES[id], basePath)).join('\n'),
    );
    return () => {
      headStyle(EDITOR_FONTS_ID, undefined);
      headStyle(DRAFT_STYLE_ID, undefined);
    };
  }, []);

  const change = (next: Partial<CustomSkin>) => {
    setProblem('');
    setDraft((current) => ({ ...current, ...next }));
  };

  const pickColour = (pick: ColourPick, value: string) => {
    const result = editColours(
      colours,
      scheme,
      pick,
      value,
      image ? scrim : undefined,
    );
    change({ schemes: { ...draft.schemes, [scheme]: result.colours } });
    setAdjusted((current) => ({
      ...current,
      [scheme]: movedPicks(result.adjusted),
    }));
  };

  /** Both schemes' text moved where it must be to stay readable over the image under `veil`. */
  const fitImage = (schemes: CustomSkin['schemes'], veil: number) => {
    const light = fitToImage(schemes.light, 'light', veil);
    const dark = fitToImage(schemes.dark, 'dark', veil);
    setAdjusted({
      light: movedPicks(light.adjusted),
      dark: movedPicks(dark.adjusted),
    });
    return { light: light.colours, dark: dark.colours };
  };

  const setScrim = (veil: number) =>
    change({ scrim: veil, schemes: fitImage(draft.schemes, veil) });

  const pickImage = async (file: File) => {
    setProblem('');
    setReading(true);
    try {
      const smaller = await downscaleImage(file);
      setImage(smaller);
      // A new image starts at the default veil, or thicker if the page colours need it.
      setScrim(Math.max(DEFAULT_SCRIM, minimum));
    } catch {
      setProblem(t('skinEditor.imageProblem'));
    } finally {
      setReading(false);
    }
  };

  const save = () => {
    const skin: CustomSkin = {
      ...draft,
      name: cleanName(draft.name) ?? t('skinEditor.untitled'),
      scrim,
      // A page colour changed since may have thickened the veil: the text follows it.
      schemes: image ? fitImage(draft.schemes, scrim) : draft.schemes,
    };
    if (checkCustomSkin(skin, image !== undefined).length > 0) {
      setProblem(t('skinEditor.invalid'));
      return;
    }
    onSave(skin, image);
  };

  const notice = adjusted[scheme] ?? [];

  return (
    <section
      className="surface card space-y-5 p-4 sm:p-5"
      aria-labelledby={`${nameId}-title`}
      data-testid="skin-editor"
    >
      <h2 id={`${nameId}-title`} className="text-base font-semibold">
        {t(isNew ? 'skinEditor.newTitle' : 'skinEditor.editTitle')}
      </h2>

      <div className="space-y-1.5">
        <label htmlFor={nameId} className="text-sm font-semibold">
          {t('skinEditor.name')}
        </label>
        <input
          id={nameId}
          className={input}
          value={draft.name}
          maxLength={NAME_LENGTH}
          onChange={(event) => change({ name: event.target.value })}
          data-testid="skin-name"
        />
      </div>

      <div className="space-y-2 md:sticky md:top-20 md:z-10">
        <Segmented<Scheme>
          label={t('skinEditor.scheme')}
          options={(['light', 'dark'] as const).map((value) => ({
            value,
            label: t(`theme.${value}`),
          }))}
          value={scheme}
          onChange={setScheme}
          testId="skin-scheme"
        />
        <SkinPreview
          skinId={DRAFT_ID}
          name={cleanName(draft.name) ?? t('skinEditor.untitled')}
          scheme={scheme}
          image={image}
          scrim={scrim}
        />
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-semibold">
          {t('skinEditor.colours', { scheme: t(`theme.${scheme}`) })}
        </legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {COLOUR_PICKS.map((pick) => (
            <label
              key={pick}
              className="flex min-h-12 items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-1.5"
            >
              <span className="text-sm font-semibold">
                {t(`skinEditor.colour.${pick}`)}
              </span>
              <span className="flex items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">
                  {colours[pick]}
                </span>
                <input
                  type="color"
                  value={colours[pick]}
                  onChange={(event) => pickColour(pick, event.target.value)}
                  className="h-9 w-11 cursor-pointer rounded-md border border-control-border bg-card p-0.5"
                  data-testid={`skin-colour-${pick}`}
                />
              </span>
            </label>
          ))}
        </div>
        <div role="status" data-testid="contrast-notice">
          {notice.length > 0 && (
            <div className="rounded-lg border border-accent bg-accent/10 p-3 text-sm">
              <p className="font-semibold">{t('skinEditor.contrastMoved')}</p>
              <ul className="mt-1 space-y-0.5">
                {notice.map((change) => (
                  <li key={change.token} className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="h-3.5 w-3.5 rounded-sm border border-control-border"
                      style={{ background: change.to }}
                    />
                    {t('skinEditor.contrastChange', {
                      colour: t(
                        `skinEditor.colour.${change.token as ColourPick}`,
                      ),
                      from: change.from,
                      to: change.to,
                    })}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">
          {t('skinEditor.font')}
        </legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {FONT_IDS.map((id) => (
            <Choice
              key={id}
              name="skin-font"
              checked={draft.font === id}
              onChange={() => change({ font: id })}
              testId={`skin-font-${id}`}
            >
              <span
                className="text-lg leading-tight"
                style={{ fontFamily: fontStack(FONT_FILES[id]) }}
              >
                {FONT_FILES[id].family}
              </span>
            </Choice>
          ))}
        </div>
      </fieldset>

      {(['pattern', 'ornament'] as const).map((part) => (
        <fieldset key={part}>
          <legend className="mb-2 text-sm font-semibold">
            {t(`skinEditor.${part}`)}
          </legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {ART_CHOICES.map((choice) => {
              const art = choice === NO_ART ? undefined : worldSkin(choice)!;
              return (
                <Choice
                  key={choice}
                  name={`skin-${part}`}
                  checked={draft[part] === choice}
                  onChange={() => change({ [part]: choice })}
                  testId={`skin-${part}-${choice}`}
                >
                  <span
                    aria-hidden="true"
                    className="block h-10 w-full rounded-md border border-border"
                    style={{
                      backgroundColor: colours.background,
                      backgroundImage: art
                        ? artUrl(art[part], colours.ornament)
                        : undefined,
                      backgroundRepeat:
                        part === 'pattern' ? 'repeat' : 'no-repeat',
                      backgroundPosition:
                        part === 'pattern' ? undefined : '4px 4px',
                      backgroundSize:
                        part === 'pattern' ? undefined : '28px auto',
                    }}
                  />
                  <span className="mt-1 block text-sm">
                    {choice === NO_ART
                      ? t('skinEditor.noArt')
                      : skinName(t, choice)}
                  </span>
                </Choice>
              );
            })}
          </div>
        </fieldset>
      ))}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Select
          label={t('skinEditor.material')}
          value={draft.dice.material}
          options={SKIN_MATERIALS.map((value) => ({
            value,
            label: t(`diceSkin.${value}` as TranslationKey),
          }))}
          onChange={(material) => change({ dice: { ...draft.dice, material } })}
          testId="skin-material"
        />
        <Select
          label={t('skinEditor.table')}
          value={draft.dice.table}
          options={SKIN_TABLES.map((value) => ({
            value,
            label: t(`diceTable.${value}` as TranslationKey),
          }))}
          onChange={(table) => change({ dice: { ...draft.dice, table } })}
          testId="skin-table"
        />
        <Select
          label={t('skinEditor.sound')}
          value={draft.sound}
          options={SOUND_PACK_IDS.map((value) => ({
            value,
            label: t(`settings.soundPacks.${value}`),
          }))}
          onChange={(sound) => change({ sound: sound as SoundPackId })}
          testId="skin-sound"
        />
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">
          {t('skinEditor.image')}
        </legend>
        <p className="text-sm text-muted-foreground">
          {t('skinEditor.imageHelp')}
        </p>
        <div className="flex flex-wrap gap-2">
          <label
            htmlFor={fileId}
            className={`${secondaryButton} cursor-pointer`}
          >
            {t(image ? 'skinEditor.imageReplace' : 'skinEditor.imageChoose')}
          </label>
          <input
            id={fileId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={reading}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void pickImage(file);
              event.target.value = '';
            }}
            data-testid="skin-image-input"
          />
          {image && (
            <button
              type="button"
              className={quietButton}
              onClick={() => setImage(undefined)}
              data-testid="skin-image-remove"
            >
              {t('skinEditor.imageRemove')}
            </button>
          )}
        </div>
        {image && (
          <div className="space-y-1">
            <label htmlFor={scrimId} className="text-sm font-semibold">
              {t('skinEditor.scrim', {
                value: formatWholePercent(scrim, locale),
              })}
            </label>
            <input
              id={scrimId}
              type="range"
              min={minimum}
              max={1}
              step={1 / SCRIM_STEPS}
              value={scrim}
              onChange={(event) => setScrim(Number(event.target.value))}
              className="block w-full accent-accent"
              data-testid="skin-scrim"
            />
            <p className="text-xs text-muted-foreground">
              {t('skinEditor.scrimHelp', {
                value: formatWholePercent(minimum, locale),
              })}
            </p>
          </div>
        )}
      </fieldset>

      {problem && (
        <p
          role="alert"
          className="text-sm text-danger"
          data-testid="skin-problem"
        >
          {problem}
        </p>
      )}
      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        <button
          type="button"
          className={primaryButton}
          onClick={save}
          disabled={reading}
          data-testid="skin-save"
        >
          {t('skinEditor.save')}
        </button>
        <button type="button" className={secondaryButton} onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </section>
  );
}

/** One option of a group, a radio styled as a tile. */
function Choice({
  name,
  checked,
  onChange,
  testId,
  children,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <label
      className="press block cursor-pointer rounded-lg border border-border bg-card p-2 hover:border-control-border has-[:checked]:border-accent has-[:checked]:shadow-[0_0_0_1px_var(--accent)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent"
      data-testid={testId}
    >
      <input
        type="radio"
        className="sr-only"
        name={name}
        checked={checked}
        onChange={onChange}
      />
      {children}
    </label>
  );
}

function Select({
  label,
  value,
  options,
  onChange,
  testId,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  testId: string;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <select
        id={id}
        className={input}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        data-testid={testId}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

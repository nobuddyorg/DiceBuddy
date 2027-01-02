'use client';

import Link from 'next/link';
import { flushSync } from 'react-dom';

import { skinName } from '@/components/skins/names';
import { applyAppearance } from '@/components/shell/useAppearance';
import { Icon } from '@/components/shell/Icon';
import { secondaryButton } from '@/components/ui/classes';
import { Switch } from '@/components/ui/Switch';
import { useI18n } from '@/i18n/useI18n';
import {
  ACCENTS,
  lookFixedScheme,
  lookScheme,
  PALETTES,
  schemeFor,
  type Accent,
  type Appearance,
  type Palette,
  type SkinChoice,
} from '@/appearance/appearance';
import { reducedMotionNow } from '@/lib/useMotion';
import {
  mirrorAppearance,
  resolveTheme,
  THEME_MEDIA_QUERY,
  useTheme,
} from '@/appearance/useTheme';
import {
  isCustomSkinId,
  NO_SKIN,
  SKIN_CHOICES,
  worldSkin,
} from '@/appearance/worldSkins';
import { useAppState } from '@/state/AppState';

/**
 * Settings → Appearance, below language and light/dark: the style (palette), the accent, the world skin, grain and
 * motion. Each style and skin is previewed live: the tile carries the same attributes <html> would, so it shows the
 * real tokens.
 */
export function AppearanceSettings() {
  const { t } = useI18n();
  const app = useAppState();
  const { resolved, chosen } = useTheme();
  const appearance = app.settings.appearance;
  const fixed = lookFixedScheme(appearance);
  const skin = worldSkin(appearance.skin);
  const change = useLookChange();

  return (
    <div className="space-y-5 pt-2">
      <fieldset data-testid="settings-palette">
        <legend className="eyebrow mb-2">{t('appearance.style')}</legend>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 [&>:last-child:nth-child(odd)]:col-span-2 sm:[&>:last-child:nth-child(odd)]:col-span-1">
          {PALETTES.map((palette) => (
            <PaletteOption
              key={palette}
              palette={palette}
              accent={appearance.accent}
              scheme={schemeFor(palette, resolved)}
              checked={appearance.palette === palette}
              onChange={(origin) => change({ palette }, origin)}
            />
          ))}
        </div>
        {skin && (
          <p
            className="mt-2 text-sm text-muted-foreground"
            data-testid="skin-overrides"
          >
            {t('appearance.skinOn', {
              skin: skinName(t, appearance.skin),
            })}
          </p>
        )}
        {fixed && (
          <p
            className="mt-2 text-sm text-muted-foreground"
            data-testid="palette-fixed-scheme"
          >
            {t(
              fixed === 'dark'
                ? 'appearance.alwaysDark'
                : 'appearance.alwaysLight',
              {
                palette: t(`appearance.palettes.${appearance.palette}.name`),
              },
            )}
          </p>
        )}
      </fieldset>

      <fieldset data-testid="settings-accent">
        <legend className="eyebrow mb-2">{t('appearance.accent')}</legend>
        <div className="flex flex-wrap gap-1">
          {ACCENTS.map((accent) => (
            <AccentOption
              key={accent}
              accent={accent}
              scheme={resolved}
              checked={appearance.accent === accent}
              onChange={(origin) => change({ accent }, origin)}
            />
          ))}
        </div>
      </fieldset>

      <fieldset data-testid="settings-skin">
        <legend className="eyebrow mb-1">{t('appearance.skins')}</legend>
        <p className="mb-2.5 text-sm text-muted-foreground">
          {t('appearance.skinsHelp')}
        </p>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {SKIN_CHOICES.map((choice) => (
            <SkinOption
              key={choice}
              skin={choice}
              palette={appearance.palette}
              accent={appearance.accent}
              scheme={
                choice === NO_SKIN
                  ? schemeFor(appearance.palette, chosen)
                  : chosen
              }
              checked={appearance.skin === choice}
              onChange={(origin) => change({ skin: choice }, origin)}
            />
          ))}
          {app.customSkins.map(({ id }) => (
            <SkinOption
              key={id}
              skin={id}
              palette={appearance.palette}
              accent={appearance.accent}
              scheme={chosen}
              checked={appearance.skin === id}
              onChange={(origin) => change({ skin: id }, origin)}
            />
          ))}
        </div>
        {skin && (
          <div className="mt-3 border-y border-border">
            <Switch
              label={t('appearance.extreme')}
              description={t('appearance.extremeHelp', {
                skin: skinName(t, appearance.skin),
              })}
              checked={appearance.extreme}
              onChange={(extreme) => change({ extreme })}
              testId="setting-extreme"
            />
          </div>
        )}
        <Link
          href="/settings/skins/"
          className={`${secondaryButton} mt-3`}
          data-testid="open-skin-editor"
        >
          {t(
            app.customSkins.length > 0
              ? 'skinEditor.manage'
              : 'skinEditor.makeYourOwn',
          )}
        </Link>
      </fieldset>

      <div className="divide-y divide-border border-t border-border">
        <Switch
          label={t('appearance.grain')}
          description={t('appearance.grainHelp')}
          checked={appearance.grain}
          onChange={(grain) => change({ grain })}
          testId="setting-grain"
        />
        <Switch
          label={t('appearance.reduceMotion')}
          description={t('appearance.reduceMotionHelp')}
          checked={appearance.reduceMotion}
          onChange={(reduceMotion) => change({ reduceMotion })}
          testId="setting-reduce-motion"
        />
      </div>
    </div>
  );
}

/** Where a change was made from, so the new look can open out from there. */
type Origin = { readonly x: number; readonly y: number } | undefined;

function originOf(event: React.SyntheticEvent<HTMLElement>): Origin {
  const box = (
    event.currentTarget.closest('label') ?? event.currentTarget
  ).getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/**
 * Stores a change of look and shows it at once. A change of style or accent opens out in a circle from the control
 * tapped, through the View Transitions API where the browser has it and motion is welcome; elsewhere it just swaps.
 */
function useLookChange() {
  const app = useAppState();
  const { preference } = useTheme();

  return (change: Partial<Appearance>, origin?: Origin) => {
    const next: Appearance = { ...app.settings.appearance, ...change };
    const apply = () => {
      flushSync(() => app.updateSettings({ appearance: next }));
      applyAppearance(next);
      // The palette (with no skin on) may fix the scheme; set it now, in the same frame, rather than in an effect later.
      const chosen = resolveTheme(
        preference,
        window.matchMedia(THEME_MEDIA_QUERY).matches,
      );
      document.documentElement.setAttribute(
        'data-theme',
        lookScheme(next, chosen),
      );
      mirrorAppearance(next);
    };

    const root = document.documentElement;
    if (
      !origin ||
      typeof document.startViewTransition !== 'function' ||
      reducedMotionNow()
    ) {
      apply();
      return;
    }
    root.setAttribute('data-vt', 'theme');
    const transition = document.startViewTransition(apply);
    const radius = Math.hypot(
      Math.max(origin.x, window.innerWidth - origin.x),
      Math.max(origin.y, window.innerHeight - origin.y),
    );
    transition.ready
      .then(() =>
        root.animate(
          {
            clipPath: [
              `circle(0px at ${origin.x}px ${origin.y}px)`,
              `circle(${radius}px at ${origin.x}px ${origin.y}px)`,
            ],
          },
          {
            duration: 620,
            easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
            pseudoElement: '::view-transition-new(root)',
          },
        ),
      )
      .catch(() => undefined);
    void transition.finished
      .catch(() => undefined)
      .finally(() => root.removeAttribute('data-vt'));
  };
}

function PaletteOption({
  palette,
  accent,
  scheme,
  checked,
  onChange,
}: {
  palette: Palette;
  accent: Accent;
  scheme: 'light' | 'dark';
  checked: boolean;
  onChange: (origin: Origin) => void;
}) {
  const { t } = useI18n();
  return (
    <label
      className="press group relative block cursor-pointer rounded-xl border border-border p-1.5 hover:border-control-border has-[:checked]:border-accent has-[:checked]:shadow-[0_0_0_1px_var(--accent)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent"
      data-testid={`palette-${palette}`}
    >
      <input
        type="radio"
        className="sr-only"
        name="palette"
        value={palette}
        checked={checked}
        onChange={(event) => onChange(originOf(event))}
      />
      {/* The preview: the real tokens of this style, in its scheme, with the chosen accent. */}
      <span
        aria-hidden="true"
        className="swatch block h-20 overflow-hidden rounded-lg border border-border p-2"
        data-theme={scheme}
        data-palette={palette}
        data-accent={accent}
      >
        <span className="surface flex h-full flex-col justify-between rounded-md p-2">
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-8 rounded-full bg-foreground" />
            <span className="h-1.5 w-5 rounded-full bg-muted-foreground/60" />
          </span>
          <span className="flex items-end justify-between">
            <span className="display-num text-lg leading-none font-semibold text-foreground">
              17
            </span>
            <span className="h-4 w-9 rounded-full bg-accent" />
          </span>
        </span>
      </span>
      <span className="flex items-start justify-between gap-1 px-1 pt-2 pb-0.5">
        <span className="min-w-0">
          <span className="block text-sm font-semibold">
            {t(`appearance.palettes.${palette}.name`)}
          </span>
          <span className="block text-xs leading-snug text-muted-foreground">
            {t(`appearance.palettes.${palette}.description`)}
          </span>
        </span>
        {checked && (
          <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
        )}
      </span>
    </label>
  );
}

/**
 * A world skin, previewed with its real tokens in the scheme it would show: its pattern and light, a card with its
 * ornaments, a heading and a figure in its type (the fallback until its font is loaded, which happens only once the
 * skin is chosen), and its accent. None previews the style and accent chosen above.
 */
function SkinOption({
  skin,
  palette,
  accent,
  scheme,
  checked,
  onChange,
}: {
  skin: SkinChoice;
  palette: Palette;
  accent: Accent;
  scheme: 'light' | 'dark';
  checked: boolean;
  onChange: (origin: Origin) => void;
}) {
  const { t } = useI18n();
  const look =
    skin === NO_SKIN
      ? { 'data-palette': palette, 'data-accent': accent }
      : { 'data-skin': skin };
  return (
    <label
      className="press group relative block cursor-pointer rounded-xl border border-border p-1.5 hover:border-control-border has-[:checked]:border-accent has-[:checked]:shadow-[0_0_0_1px_var(--accent)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent"
      data-testid={`skin-${skin}`}
    >
      <input
        type="radio"
        className="sr-only"
        name="skin"
        value={skin}
        checked={checked}
        onChange={(event) => onChange(originOf(event))}
      />
      <span
        aria-hidden="true"
        className="swatch skin-swatch block h-24 overflow-hidden rounded-lg border border-border p-2"
        data-theme={scheme}
        {...look}
      >
        <span className="surface flex h-full flex-col justify-between rounded-md p-2">
          <span className="flex items-center justify-between gap-1.5">
            <span className="[font-family:var(--font-display,inherit)] text-base leading-none font-semibold text-foreground">
              Aa
            </span>
            <span className="h-1.5 w-8 rounded-full bg-muted-foreground/60" />
          </span>
          <span className="flex items-end justify-between">
            <span className="display-num text-lg leading-none font-semibold text-foreground">
              17
            </span>
            <span className="h-4 w-9 rounded-full bg-accent" />
          </span>
        </span>
      </span>
      <span className="flex items-start justify-between gap-1 px-1 pt-2 pb-0.5">
        <span className="min-w-0">
          <span className="block text-sm font-semibold break-words">
            {skinName(t, skin)}
          </span>
          <span className="block text-xs leading-snug break-words hyphens-auto text-muted-foreground">
            {isCustomSkinId(skin)
              ? t('skinEditor.yours')
              : t(`skins.${skin}.description`)}
          </span>
        </span>
        {checked && (
          <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
        )}
      </span>
    </label>
  );
}

function AccentOption({
  accent,
  scheme,
  checked,
  onChange,
}: {
  accent: Accent;
  scheme: 'light' | 'dark';
  checked: boolean;
  onChange: (origin: Origin) => void;
}) {
  const { t } = useI18n();
  const name = t(`appearance.accents.${accent}`);
  return (
    <label
      className="press relative flex h-11 w-11 cursor-pointer items-center justify-center rounded-full has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent"
      title={name}
      data-testid={`accent-${accent}`}
    >
      <input
        type="radio"
        className="sr-only"
        name="accent"
        value={accent}
        aria-label={name}
        checked={checked}
        onChange={(event) => onChange(originOf(event))}
      />
      <span
        aria-hidden="true"
        data-theme={scheme}
        data-accent={accent}
        className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-fill text-accent-fill-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_4px_12px_-4px_var(--accent-glow)] ring-1 ring-black/10 ring-inset"
      >
        {checked && <Icon name="check" className="h-4 w-4" />}
      </span>
      {checked && (
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full border-2 border-foreground"
        />
      )}
    </label>
  );
}

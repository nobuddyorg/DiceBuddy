import type { Feature, Features } from '@/storage/schema';

export type ShortcutId =
  | 'palette'
  | 'help'
  | 'quickRoll'
  | 'roll'
  | 'toggleHidden'
  | 'toggleManual'
  | 'focusDice'
  | 'area'
  | 'newSession'
  | 'removeLastRoll'
  | 'undo'
  | 'tableMode'
  | 'copyLink'
  | 'settings';

/** A key as KeyboardEvent.key gives it (lower case for letters); `mod` is ⌘ on Apple devices, Ctrl elsewhere. */
export interface KeySpec {
  readonly key: string;
  readonly mod?: boolean;
}

export type ShortcutGroup = 'general' | 'navigation' | 'rolling' | 'session';

export interface Shortcut {
  readonly id: ShortcutId;
  readonly keys: readonly KeySpec[];
  readonly group: ShortcutGroup;
  /** The extra that has to be on for it to do anything. */
  readonly feature?: Feature;
  /** Handled by the page that is open (the Roll page rolls), so it only fires where a page took it on. */
  readonly page?: boolean;
  /** Fires even while typing in a field or with a dialog open. */
  readonly anywhere?: boolean;
}

const AREA_KEYS = ['1', '2', '3', '4', '5'] as const;

/** Every shortcut, in the order the shortcut sheet and Help list them. */
export const SHORTCUTS: readonly Shortcut[] = [
  {
    id: 'palette',
    keys: [{ key: 'k', mod: true }],
    group: 'general',
    anywhere: true,
  },
  { id: 'help', keys: [{ key: '?' }], group: 'general' },
  { id: 'undo', keys: [{ key: 'z', mod: true }], group: 'general' },
  { id: 'settings', keys: [{ key: ',' }], group: 'general' },
  {
    id: 'area',
    keys: AREA_KEYS.map((key) => ({ key })),
    group: 'navigation',
  },
  {
    id: 'tableMode',
    keys: [{ key: 't' }],
    group: 'navigation',
    feature: 'tableMode',
  },
  {
    id: 'roll',
    keys: [{ key: ' ' }, { key: 'Enter' }, { key: 'r' }],
    group: 'rolling',
    page: true,
  },
  { id: 'quickRoll', keys: [{ key: 'q' }], group: 'rolling' },
  { id: 'focusDice', keys: [{ key: '/' }], group: 'rolling' },
  {
    id: 'toggleHidden',
    keys: [{ key: 'h' }],
    group: 'rolling',
    feature: 'hiddenRolls',
    page: true,
  },
  {
    id: 'toggleManual',
    keys: [{ key: 'm' }],
    group: 'rolling',
    feature: 'manualEntry',
    page: true,
  },
  { id: 'copyLink', keys: [{ key: 'l' }], group: 'rolling' },
  { id: 'newSession', keys: [{ key: 'n' }], group: 'session' },
  { id: 'removeLastRoll', keys: [{ key: 'z' }], group: 'session' },
];

export const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  'general',
  'navigation',
  'rolling',
  'session',
];

/** The parts of a KeyboardEvent a shortcut depends on. */
export interface KeyPress {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly repeat?: boolean;
  readonly isComposing?: boolean;
}

/** The parts of the focused element that decide whether a key is someone typing or pressing a control. */
export interface FocusTarget {
  readonly tagName: string;
  readonly type?: string;
  readonly role?: string | null;
  readonly isContentEditable?: boolean;
  readonly href?: boolean;
}

const NON_TEXT_INPUTS = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

/** Whether keys pressed in `target` are text being typed: a text field, a text area, a select, editable content. */
export function isTypingTarget(target: FocusTarget | undefined): boolean {
  if (!target) return false;
  const tag = target.tagName.toUpperCase();
  if (target.isContentEditable) return true;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT')
    // Stryker disable next-line StringLiteral: an input without a type is a text field; no name in the set is '' either.
    return !NON_TEXT_INPUTS.has((target.type ?? 'text').toLowerCase());
  return target.role === 'combobox' || target.role === 'textbox';
}

const INTERACTIVE_ROLES = new Set([
  'button',
  'link',
  'checkbox',
  'switch',
  'radio',
  'tab',
  'option',
  'menuitem',
  'slider',
]);

/** Whether Space and Enter already do something on `target` (press the button, follow the link), so they are left to it. */
export function isInteractiveTarget(target: FocusTarget | undefined): boolean {
  if (!target) return false;
  const tag = target.tagName.toUpperCase();
  if (['BUTTON', 'SUMMARY', 'INPUT', 'SELECT', 'TEXTAREA'].includes(tag))
    return true;
  if (tag === 'A' && target.href) return true;
  // Stryker disable next-line StringLiteral: no role is no interactive role, whatever stands in for it.
  return INTERACTIVE_ROLES.has(target.role ?? '');
}

export interface ShortcutContext {
  readonly features: Features;
  /** The element with focus, described. */
  readonly target?: FocusTarget;
  /** Whether a modal dialog is open: its keys are its own. */
  readonly dialogOpen: boolean;
  /** The page-handled shortcuts the open page has taken on. */
  readonly pageHandles: ReadonlySet<ShortcutId>;
}

export interface ShortcutMatch {
  readonly id: ShortcutId;
  /** For `area`: which of the bottom bar's areas, from 0. */
  readonly index?: number;
}

function keyMatches(spec: KeySpec, press: KeyPress): boolean {
  const mod = press.ctrlKey || press.metaKey;
  if (Boolean(spec.mod) !== mod) return false;
  // Alt composes characters on many layouts (@ on a Mac, { on a German keyboard): a key with Alt is never a shortcut.
  if (press.altKey) return false;
  return press.key.length === 1
    ? press.key.toLowerCase() === spec.key.toLowerCase()
    : press.key === spec.key;
}

/** The shortcut a key press means in this context, if any. Shift is left out of it: `?` takes Shift on most layouts. */
export function matchShortcut(
  press: KeyPress,
  context: ShortcutContext,
  shortcuts: readonly Shortcut[] = SHORTCUTS,
): ShortcutMatch | undefined {
  if (press.isComposing || press.key === 'Process' || press.key === 'Dead')
    return undefined;
  const typing = isTypingTarget(context.target);
  for (const shortcut of shortcuts) {
    const index = shortcut.keys.findIndex((spec) => keyMatches(spec, press));
    if (index < 0) continue;
    if (!shortcut.anywhere && (typing || context.dialogOpen)) continue;
    // Holding a key down would roll on and on; only a palette toggle may repeat harmlessly, and it does not either.
    if (press.repeat) continue;
    if (shortcut.feature && !context.features[shortcut.feature]) continue;
    if (shortcut.page && !context.pageHandles.has(shortcut.id)) continue;
    const key = shortcut.keys[index].key;
    if ((key === ' ' || key === 'Enter') && isInteractiveTarget(context.target))
      continue;
    return shortcut.id === 'area' ? { id: 'area', index } : { id: shortcut.id };
  }
  return undefined;
}

/** How the keys without a letter are called in the app's language: "Space" and "Ctrl", "Leertaste" and "Strg". */
export interface KeyNames {
  readonly space: string;
  readonly ctrl: string;
}

/** A key for display: ["⌘", "K"] on Apple devices, ["Ctrl", "K"] elsewhere; Space spelled out. */
export function keyLabel(
  spec: KeySpec,
  apple: boolean,
  names: KeyNames,
): string[] {
  const key =
    spec.key === ' '
      ? names.space
      : spec.key === 'Enter'
        ? '↵'
        : spec.key.length === 1
          ? spec.key.toUpperCase()
          : spec.key;
  return spec.mod ? [apple ? '⌘' : names.ctrl, key] : [key];
}

/** Whether the device is an Apple one, where ⌘ takes the place of Ctrl; from the user agent, as nothing else tells. */
export function isApplePlatform(userAgent: string): boolean {
  return /Mac|iPhone|iPad|iPod/.test(userAgent);
}

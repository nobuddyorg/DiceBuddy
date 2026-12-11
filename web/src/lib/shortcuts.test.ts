import { describe, expect, it } from 'vitest';

import { DEFAULT_FEATURES, FEATURES, type Features } from '@/storage/schema';

import {
  isApplePlatform,
  isInteractiveTarget,
  isTypingTarget,
  keyLabel,
  matchShortcut,
  SHORTCUT_GROUPS,
  SHORTCUTS,
  type KeyPress,
  type ShortcutContext,
  type ShortcutId,
} from './shortcuts';

const allOn = Object.fromEntries(
  FEATURES.map((feature) => [feature, true]),
) as Features;

const press = (key: string, extra: Partial<KeyPress> = {}): KeyPress => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...extra,
});

const context = (extra: Partial<ShortcutContext> = {}): ShortcutContext => ({
  features: allOn,
  dialogOpen: false,
  pageHandles: new Set<ShortcutId>(['roll', 'toggleHidden', 'toggleManual']),
  target: { tagName: 'BODY' },
  ...extra,
});

describe('matchShortcut', () => {
  it('opens the palette with Ctrl+K or ⌘K, even while typing or in a dialog', () => {
    for (const mod of [{ ctrlKey: true }, { metaKey: true }])
      expect(
        matchShortcut(
          press('K', mod),
          context({ target: { tagName: 'INPUT' }, dialogOpen: true }),
        ),
      ).toEqual({ id: 'palette' });
  });

  it('matches single keys, case-insensitively', () => {
    expect(matchShortcut(press('?'), context())).toEqual({ id: 'help' });
    expect(matchShortcut(press('N'), context())).toEqual({ id: 'newSession' });
    expect(matchShortcut(press('/'), context())).toEqual({ id: 'focusDice' });
    expect(matchShortcut(press(','), context())).toEqual({ id: 'settings' });
    expect(matchShortcut(press('q'), context())).toEqual({ id: 'quickRoll' });
    expect(matchShortcut(press('l'), context())).toEqual({ id: 'copyLink' });
    expect(matchShortcut(press('t'), context())).toEqual({ id: 'tableMode' });
  });

  it('tells Z from Ctrl+Z', () => {
    expect(matchShortcut(press('z'), context())).toEqual({
      id: 'removeLastRoll',
    });
    expect(matchShortcut(press('z', { ctrlKey: true }), context())).toEqual({
      id: 'undo',
    });
    expect(matchShortcut(press('n', { ctrlKey: true }), context())).toBe(
      undefined,
    );
  });

  it('numbers the areas from 1', () => {
    expect(matchShortcut(press('1'), context())).toEqual({
      id: 'area',
      index: 0,
    });
    expect(matchShortcut(press('5'), context())).toEqual({
      id: 'area',
      index: 4,
    });
    expect(matchShortcut(press('6'), context())).toBeUndefined();
  });

  it('never fires while typing, with a dialog open, with Alt, repeated or composing', () => {
    for (const target of [
      { tagName: 'INPUT' },
      { tagName: 'input', type: 'number' },
      { tagName: 'TEXTAREA' },
      { tagName: 'SELECT' },
      { tagName: 'DIV', isContentEditable: true },
      { tagName: 'DIV', role: 'combobox' },
    ])
      expect(matchShortcut(press('n'), context({ target }))).toBeUndefined();
    expect(
      matchShortcut(press('n'), context({ dialogOpen: true })),
    ).toBeUndefined();
    expect(
      matchShortcut(press('n', { altKey: true }), context()),
    ).toBeUndefined();
    expect(
      matchShortcut(press('r', { repeat: true }), context()),
    ).toBeUndefined();
    expect(
      matchShortcut(press('n', { isComposing: true }), context()),
    ).toBeUndefined();
    expect(matchShortcut(press('Process'), context())).toBeUndefined();
    expect(matchShortcut(press('Dead'), context())).toBeUndefined();
  });

  it('fires from a switch or a button, which take no text', () => {
    expect(
      matchShortcut(
        press('n'),
        context({ target: { tagName: 'INPUT', type: 'checkbox' } }),
      ),
    ).toEqual({ id: 'newSession' });
    expect(
      matchShortcut(press('r'), context({ target: { tagName: 'BUTTON' } })),
    ).toEqual({ id: 'roll' });
  });

  it('leaves Space and Enter to a focused control', () => {
    expect(matchShortcut(press(' '), context())).toEqual({ id: 'roll' });
    expect(matchShortcut(press('Enter'), context())).toEqual({ id: 'roll' });
    for (const target of [
      { tagName: 'BUTTON' },
      { tagName: 'A', href: true },
      { tagName: 'DIV', role: 'switch' },
      { tagName: 'INPUT', type: 'checkbox' },
    ])
      expect(matchShortcut(press(' '), context({ target }))).toBeUndefined();
    expect(
      matchShortcut(press(' '), context({ target: { tagName: 'A' } })),
    ).toEqual({ id: 'roll' });
  });

  it('fires page shortcuts only where a page took them on', () => {
    expect(
      matchShortcut(press('r'), context({ pageHandles: new Set() })),
    ).toBeUndefined();
  });

  it('fires feature shortcuts only with the extra on', () => {
    const off = context({ features: DEFAULT_FEATURES });
    expect(matchShortcut(press('h'), off)).toBeUndefined();
    expect(matchShortcut(press('m'), off)).toBeUndefined();
    expect(matchShortcut(press('t'), off)).toBeUndefined();
    expect(matchShortcut(press('h'), context())).toEqual({
      id: 'toggleHidden',
    });
  });

  it('works without a focused element', () => {
    expect(matchShortcut(press('?'), context({ target: undefined }))).toEqual({
      id: 'help',
    });
  });
});

describe('targets', () => {
  it('tells typing from pressing', () => {
    expect(isTypingTarget(undefined)).toBe(false);
    expect(isTypingTarget({ tagName: 'input', type: 'search' })).toBe(true);
    expect(isTypingTarget({ tagName: 'INPUT', type: 'RANGE' })).toBe(false);
    expect(isTypingTarget({ tagName: 'DIV', role: 'textbox' })).toBe(true);
    expect(isTypingTarget({ tagName: 'DIV' })).toBe(false);
    expect(isInteractiveTarget(undefined)).toBe(false);
    expect(isInteractiveTarget({ tagName: 'summary' })).toBe(true);
    expect(isInteractiveTarget({ tagName: 'DIV', role: 'option' })).toBe(true);
    expect(isInteractiveTarget({ tagName: 'DIV' })).toBe(false);
  });
});

describe('the list', () => {
  it('has ids and keys that are unique, and groups that exist', () => {
    const ids = SHORTCUTS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const keys = SHORTCUTS.flatMap((s) =>
      s.keys.map((k) => `${k.mod ? 'mod+' : ''}${k.key}`),
    );
    expect(new Set(keys).size).toBe(keys.length);
    for (const shortcut of SHORTCUTS)
      expect(SHORTCUT_GROUPS).toContain(shortcut.group);
  });
});

describe('labels', () => {
  it('spell keys for the platform', () => {
    const english = { space: 'Space', ctrl: 'Ctrl' };
    const german = { space: 'Leertaste', ctrl: 'Strg' };
    expect(keyLabel({ key: 'k', mod: true }, true, english)).toEqual([
      '⌘',
      'K',
    ]);
    expect(keyLabel({ key: 'k', mod: true }, false, german)).toEqual([
      'Strg',
      'K',
    ]);
    expect(keyLabel({ key: ' ' }, false, german)).toEqual(['Leertaste']);
    expect(keyLabel({ key: 'Enter' }, false, english)).toEqual(['↵']);
    expect(keyLabel({ key: 'Escape' }, false, english)).toEqual(['Escape']);
    expect(keyLabel({ key: '?' }, false, english)).toEqual(['?']);
  });

  it('know Apple devices', () => {
    expect(isApplePlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X)')).toBe(
      true,
    );
    expect(isApplePlatform('Mozilla/5.0 (iPhone; CPU iPhone OS)')).toBe(true);
    expect(isApplePlatform('Mozilla/5.0 (X11; Linux x86_64)')).toBe(false);
  });
});

describe('shortcuts, in detail', () => {
  it('toggles hidden and manual rolls only where the page took them on', () => {
    expect(matchShortcut(press('h'), context())).toEqual({
      id: 'toggleHidden',
    });
    expect(matchShortcut(press('m'), context())).toEqual({
      id: 'toggleManual',
    });
    const noPage = context({ pageHandles: new Set() });
    expect(matchShortcut(press('h'), noPage)).toBeUndefined();
    expect(matchShortcut(press('m'), noPage)).toBeUndefined();
    expect(
      matchShortcut(
        press('m'),
        context({ features: { ...allOn, manualEntry: false } }),
      ),
    ).toBeUndefined();
  });

  it('treats inputs that take no text as controls', () => {
    for (const type of [
      'button',
      'color',
      'file',
      'image',
      'radio',
      'reset',
      'submit',
    ])
      expect(isTypingTarget({ tagName: 'INPUT', type })).toBe(false);
    expect(isTypingTarget({ tagName: 'INPUT', type: 'text' })).toBe(true);
  });

  it('knows selects and text areas take Enter, and only links follow an href', () => {
    expect(isInteractiveTarget({ tagName: 'select' })).toBe(true);
    expect(isInteractiveTarget({ tagName: 'textarea' })).toBe(true);
    expect(isInteractiveTarget({ tagName: 'DIV', href: true })).toBe(false);
  });

  it('leaves Enter on a button to the button, and rolls with it elsewhere', () => {
    const button = context({ target: { tagName: 'BUTTON' } });
    expect(matchShortcut(press('Enter'), button)).toBeUndefined();
    expect(matchShortcut(press('Enter'), context())).toEqual({ id: 'roll' });
  });

  it('matches named keys as spelled', () => {
    expect(matchShortcut(press('enter'), context())).toBeUndefined();
  });

  it('ignores dead keys and keys an input method is still composing, whatever the list', () => {
    for (const key of ['Dead', 'Process'])
      expect(
        matchShortcut(press(key), context(), [
          { id: 'help', keys: [{ key }], group: 'general' },
        ]),
      ).toBeUndefined();
  });
});

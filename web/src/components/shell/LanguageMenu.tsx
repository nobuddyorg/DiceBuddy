'use client';

import { useEffect, useId, useRef, useState } from 'react';

import { LANGUAGES, nativeName, type Language } from '@/i18n/languages';
import { useI18n } from '@/i18n/useI18n';

import { Icon } from './Icon';

/** The menu's languages, in order. */
const items = (menu: HTMLElement) => [
  ...menu.querySelectorAll<HTMLElement>('[role="menuitemradio"]'),
];

/**
 * The header's language picker: a button as narrow as the theme button, showing the current language's code, that opens
 * a menu of every language by its own name. However many languages there are, the header gives it the same room.
 *
 * A WAI-ARIA menu button: Enter, Space or an arrow key opens it on the current language; the arrows, Home, End and a
 * letter move through it; Enter or Space picks; Escape closes it and returns to the button; Tab or a tap elsewhere
 * closes it. Each name is marked as being in its own language, so a screen reader says "Deutsch" in German.
 */
export function LanguageMenu({ buttonClassName }: { buttonClassName: string }) {
  const { t, language, setLanguage } = useI18n();
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  // Where focus goes as the menu opens: the current language, or the last for an up arrow.
  const opening = useRef<number>(0);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    items(menu.current!)[opening.current].focus();
    const away = (event: PointerEvent) => {
      if (!wrapper.current!.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const show = (at: number) => {
    opening.current = at;
    setOpen(true);
  };

  const close = () => {
    setOpen(false);
    button.current!.focus();
  };

  const choose = (next: Language) => {
    setLanguage(next);
    close();
  };

  const onButtonKey = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      show(
        event.key === 'ArrowUp'
          ? LANGUAGES.length - 1
          : LANGUAGES.indexOf(language),
      );
    }
  };

  const onMenuKey = (event: React.KeyboardEvent) => {
    const all = items(menu.current!);
    const at = all.indexOf(document.activeElement as HTMLElement);
    const focus = (index: number) =>
      all[(index + all.length) % all.length].focus();
    switch (event.key) {
      case 'ArrowDown':
        focus(at + 1);
        break;
      case 'ArrowUp':
        focus(at - 1);
        break;
      case 'Home':
        focus(0);
        break;
      case 'End':
        focus(all.length - 1);
        break;
      case 'Escape':
        close();
        break;
      case 'Enter':
      case ' ':
        // The item is a button: these pick it.
        return;
      case 'Tab':
        // Focus moves on to the next control as usual; the menu goes.
        setOpen(false);
        return;
      default: {
        if (event.key.length !== 1 || event.ctrlKey || event.metaKey) return;
        // A letter goes to the next language whose name starts with it, as in a native menu.
        const letter = event.key.toLocaleLowerCase();
        const next = LANGUAGES.map(
          (_, step) => (at + 1 + step) % all.length,
        ).find((index) =>
          nativeName(LANGUAGES[index]).toLocaleLowerCase().startsWith(letter),
        );
        if (next !== undefined) focus(next);
      }
    }
    // Handled here: no app shortcut fires on a key that moved through the menu.
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div ref={wrapper} className="relative shrink-0">
      <button
        ref={button}
        type="button"
        className={buttonClassName}
        onClick={() =>
          open ? setOpen(false) : show(LANGUAGES.indexOf(language))
        }
        onKeyDown={onButtonKey}
        aria-label={t('header.language', { language: nativeName(language) })}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        data-testid="language-toggle"
      >
        {language.toUpperCase()}
      </button>
      {open && (
        <div
          ref={menu}
          id={menuId}
          role="menu"
          // Focusable as a whole only by script: focus sits on its items.
          tabIndex={-1}
          aria-label={t('settings.language')}
          // Solid: the header's own backdrop blur keeps a nested one from blurring the page below.
          className="absolute right-0 top-full z-50 mt-1 min-w-44 rounded-xl border border-border bg-card p-1 shadow-lg"
          onKeyDown={onMenuKey}
          data-testid="language-menu"
        >
          {LANGUAGES.map((code) => (
            <button
              key={code}
              type="button"
              role="menuitemradio"
              aria-checked={code === language}
              tabIndex={-1}
              lang={code}
              className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-3 text-left text-sm font-medium text-foreground hover:bg-muted focus-visible:bg-muted"
              onClick={() => choose(code)}
              data-testid={`language-option-${code}`}
            >
              {nativeName(code)}
              {code === language && (
                <Icon name="check" className="h-4 w-4 text-accent" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

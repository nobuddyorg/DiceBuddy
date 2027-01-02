'use client';

import { useId, useRef, useState } from 'react';

import { useI18n } from '@/i18n/useI18n';
import { rank } from '@/lib/paletteQuery';
import { SHORTCUTS } from '@/lib/shortcuts';

import { COMMAND_GROUPS, useCommands, type Command } from './commands';
import { PowerIcon } from './PowerIcon';
import { usePowerTools } from './usePowerTools';
import { Keys } from './ShortcutSheet';
import { Sheet } from './Sheet';

/** The most options listed at once: enough to scroll through, few enough to stay instant. */
const MAX_RESULTS = 60;

/**
 * The command palette (⌘K / Ctrl+K): one field that finds every action, page, setting, session and favourite, rolls
 * typed dice and answers "3d6 >= 15". An editable combobox with a listbox popup, as the WAI-ARIA Authoring Practices
 * describe it: focus stays in the field, the arrow keys move the active option (aria-activedescendant).
 */
export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <Sheet
      open={open}
      onClose={onClose}
      variant="palette"
      label={t('palette.title')}
      testId="command-palette"
    >
      <PaletteBody onClose={onClose} />
    </Sheet>
  );
}

interface Section {
  readonly group: Command['group'];
  readonly items: readonly Command[];
}

/** Pinned commands first, then the ranked rest, gathered under their groups in the order their best match comes. */
function sections(commands: readonly Command[], query: string): Section[] {
  const pinned = commands.filter((command) => command.pinned);
  const ranked = rank(
    commands.filter((command) => !command.pinned),
    query,
  ).slice(0, MAX_RESULTS);
  const order = query.trim()
    ? [
        ...new Set([
          ...pinned.map((c) => c.group),
          ...ranked.map((c) => c.group),
        ]),
      ]
    : COMMAND_GROUPS;
  const all = [...pinned, ...ranked];
  return order
    .map((group) => ({
      group,
      items: all.filter((command) => command.group === group),
    }))
    .filter((section) => section.items.length > 0);
}

function PaletteBody({ onClose }: { onClose: () => void }) {
  const { t, tCount } = useI18n();
  const { apple } = usePowerTools();
  const id = useId();
  const listId = `${id}-list`;
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const commands = useCommands(query, onClose);
  const grouped = sections(commands, query);
  const flat = grouped.flatMap((section) => section.items);
  const current = flat.length === 0 ? -1 : Math.min(active, flat.length - 1);
  const optionId = (index: number) => `${id}-option-${index}`;

  const move = (to: number) => {
    if (flat.length === 0) return;
    const next = (to + flat.length) % flat.length;
    setActive(next);
    document
      .getElementById(optionId(next))
      ?.scrollIntoView({ block: 'nearest' });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        move(current + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        move(current - 1);
        break;
      case 'PageDown':
        event.preventDefault();
        move(Math.min(current + 8, flat.length - 1));
        break;
      case 'PageUp':
        event.preventDefault();
        move(Math.max(current - 8, 0));
        break;
      case 'Enter':
        event.preventDefault();
        if (current >= 0) flat[current].run();
        break;
    }
  };

  return (
    <div className="flex max-h-[inherit] flex-col">
      <div className="flex items-center gap-3 border-b border-border px-4">
        <PowerIcon
          name="search"
          className="h-5 w-5 shrink-0 text-muted-foreground"
        />
        <input
          // The palette opens to type into: focus goes straight to its field.
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          role="combobox"
          aria-expanded={flat.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={current >= 0 ? optionId(current) : undefined}
          aria-label={t('palette.input')}
          aria-describedby={`${id}-help`}
          className="min-h-14 w-full min-w-0 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
          placeholder={t('palette.placeholder')}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            listRef.current?.scrollTo({ top: 0 });
          }}
          onKeyDown={onKeyDown}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          data-testid="palette-input"
        />
        <kbd className="hidden shrink-0 rounded-md border border-b-2 border-control-border bg-muted px-1.5 py-0.5 text-xs font-semibold text-muted-foreground sm:inline">
          Esc
        </kbd>
      </div>
      <p id={`${id}-help`} className="sr-only">
        {t('palette.help')}
      </p>

      {flat.length === 0 && (
        <p
          className="px-4 py-10 text-center text-sm text-muted-foreground"
          data-testid="palette-empty"
        >
          {t('palette.none')}
        </p>
      )}
      <div
        ref={listRef}
        id={listId}
        hidden={flat.length === 0}
        role="listbox"
        aria-label={t('palette.results')}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2"
        data-testid="palette-list"
      >
        {grouped.map((section) => (
          <div
            key={section.group}
            role="group"
            aria-labelledby={`${id}-group-${section.group}`}
            className="pb-1"
          >
            <div
              role="presentation"
              id={`${id}-group-${section.group}`}
              className="px-3 pt-2 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
            >
              {t(`palette.group.${section.group}`)}
            </div>
            {section.items.map((command) => {
              const position = flat.indexOf(command);
              const selected = position === current;
              const shortcut = SHORTCUTS.find((s) => s.id === command.shortcut);
              return (
                // Keys are the field's (Enter runs the active option): options are never focused themselves.
                // eslint-disable-next-line jsx-a11y/click-events-have-key-events
                <div
                  key={command.id}
                  id={optionId(position)}
                  role="option"
                  aria-selected={selected}
                  tabIndex={-1}
                  onPointerMove={() => {
                    if (!selected) setActive(position);
                  }}
                  onClick={() => command.run()}
                  className={`relative flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
                    selected
                      ? 'bg-muted text-foreground before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-accent'
                      : 'text-foreground/90'
                  }`}
                  data-testid="palette-option"
                  data-command={command.id}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                      command.pinned
                        ? 'border-accent/40 bg-accent-fill text-accent-fill-foreground'
                        : 'border-border bg-card text-muted-foreground'
                    }`}
                  >
                    <PowerIcon name={command.icon} className="h-4.5 w-4.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {command.label}
                    </span>
                    {command.detail && (
                      <span className="mt-1 block text-accent">
                        {command.detail}
                      </span>
                    )}
                  </span>
                  {command.hint && (
                    <span
                      className={`shrink-0 tabular ${
                        command.group === 'dice'
                          ? 'text-base font-bold text-foreground'
                          : 'font-mono text-xs text-muted-foreground'
                      }`}
                    >
                      {command.hint}
                    </span>
                  )}
                  {shortcut && (
                    <span
                      className="hidden shrink-0 sm:inline-flex"
                      aria-hidden="true"
                    >
                      <Keys spec={shortcut.keys[0]} apple={apple} />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-border bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
        <span aria-live="polite" data-testid="palette-count">
          {tCount('palette.count', flat.length)}
        </span>
        <span className="hidden items-center gap-3 sm:flex" aria-hidden="true">
          <span className="inline-flex items-center gap-1">
            <Keys spec={{ key: '↑' }} apple={apple} />
            <Keys spec={{ key: '↓' }} apple={apple} />
            {t('palette.navigate')}
          </span>
          <span className="inline-flex items-center gap-1">
            <Keys spec={{ key: 'Enter' }} apple={apple} />
            {t('palette.select')}
          </span>
        </span>
      </div>
    </div>
  );
}

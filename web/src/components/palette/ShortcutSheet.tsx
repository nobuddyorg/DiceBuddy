'use client';

import { useI18n } from '@/i18n/useI18n';
import { useClientValue } from '@/lib/useClientValue';
import {
  isApplePlatform,
  keyLabel,
  SHORTCUT_GROUPS,
  SHORTCUTS,
  type KeySpec,
} from '@/lib/shortcuts';
import { useAppState } from '@/state/AppState';

import { Dialog } from '../ui/Dialog';

/** One key as a keycap. */
export function Keys({ spec, apple }: { spec: KeySpec; apple: boolean }) {
  const { t } = useI18n();
  return (
    <span className="inline-flex items-center gap-1">
      {keyLabel(spec, apple, {
        space: t('shortcuts.space'),
        ctrl: t('shortcuts.ctrl'),
      }).map((part) => (
        <kbd
          key={part}
          className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-b-2 border-control-border bg-muted px-1.5 font-sans text-xs font-semibold text-foreground"
        >
          {part}
        </kbd>
      ))}
    </span>
  );
}

/** Every shortcut, grouped, with its keys: in the shortcut sheet and in Help. */
export function ShortcutList({ headingLevel = 3 }: { headingLevel?: 3 | 4 }) {
  const { t } = useI18n();
  const app = useAppState();
  const apple = useClientValue(
    () => isApplePlatform(navigator.userAgent),
    false,
  );
  const Heading = headingLevel === 3 ? 'h3' : 'h4';
  return (
    <div className="space-y-4" data-testid="shortcut-list">
      {SHORTCUT_GROUPS.map((group) => (
        <section key={group}>
          <Heading className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t(`shortcuts.group.${group}`)}
          </Heading>
          <dl className="divide-y divide-border">
            {SHORTCUTS.filter((shortcut) => shortcut.group === group).map(
              (shortcut) => {
                const off =
                  shortcut.feature !== undefined &&
                  !app.settings.features[shortcut.feature];
                return (
                  <div
                    key={shortcut.id}
                    className="flex items-center justify-between gap-3 py-2"
                  >
                    <dt className={off ? 'text-muted-foreground' : undefined}>
                      {t(`shortcuts.${shortcut.id}`)}
                      {off && shortcut.feature && (
                        <span className="block text-xs">
                          {t('shortcuts.needs', {
                            feature: t(`features.${shortcut.feature}.label`),
                          })}
                        </span>
                      )}
                    </dt>
                    {/* It may shrink: a long name beside several keys wraps the keys rather than pushing them past the edge. */}
                    <dd className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
                      {shortcut.id === 'area' ? (
                        <>
                          <Keys spec={shortcut.keys[0]} apple={apple} />
                          <span aria-hidden="true">–</span>
                          <span className="sr-only">{t('shortcuts.to')}</span>
                          <Keys
                            spec={shortcut.keys.at(-1) as KeySpec}
                            apple={apple}
                          />
                        </>
                      ) : (
                        shortcut.keys.map((spec, index) => (
                          <span
                            key={spec.key}
                            className="inline-flex items-center gap-1.5"
                          >
                            {index > 0 && (
                              <span className="text-xs text-muted-foreground">
                                {t('shortcuts.or')}
                              </span>
                            )}
                            <Keys spec={spec} apple={apple} />
                          </span>
                        ))
                      )}
                    </dd>
                  </div>
                );
              },
            )}
          </dl>
        </section>
      ))}
    </div>
  );
}

/** The sheet "?" opens: every shortcut at a glance. */
export function ShortcutSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('shortcuts.title')}
      testId="shortcut-sheet"
    >
      <p className="text-muted-foreground">{t('shortcuts.intro')}</p>
      <ShortcutList />
    </Dialog>
  );
}

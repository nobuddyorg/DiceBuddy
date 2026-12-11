'use client';

import { useEffect, useRef } from 'react';

import { Icon } from '@/components/shell/Icon';
import { useI18n } from '@/i18n/useI18n';

import { quietButton } from './classes';

/** A modal on the native <dialog>: focus moves in and back, Escape closes, the page behind is inert. */
export function Dialog({
  open,
  onClose,
  title,
  children,
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  children: React.ReactNode;
  testId?: string;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      // jsdom has no showModal; the attribute is the closest stand-in there.
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    if (!open && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={onClose}
      aria-labelledby={testId ? `${testId}-title` : undefined}
      className="dialog-surface m-auto w-[min(32rem,calc(100vw-2rem))] p-0 text-foreground"
      data-testid={testId}
    >
      {open && (
        <div className="p-5">
          <div className="mb-4 flex items-start justify-between gap-3 border-b border-border pb-3">
            <h2
              id={testId ? `${testId}-title` : undefined}
              className="pt-1 text-base font-semibold"
            >
              {title}
            </h2>
            <button
              type="button"
              className={`${quietButton} -mr-2 -mt-1 px-3 text-muted-foreground hover:text-foreground`}
              onClick={onClose}
              aria-label={t('common.close')}
            >
              <Icon name="close" className="h-5 w-5" />
            </button>
          </div>
          <div className="space-y-3 text-sm leading-relaxed">{children}</div>
        </div>
      )}
    </dialog>
  );
}

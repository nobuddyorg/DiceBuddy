'use client';

import { useEffect, useRef } from 'react';

/**
 * A modal on the native <dialog>, as ui/Dialog is (focus in and back, Escape, the page inert), shaped for the power
 * tools: `palette` floats near the top, `sheet` rises from the bottom on a phone and sits centred on a wide screen.
 * It fades and lifts in from its @starting-style; with reduced motion it simply appears.
 */
export function Sheet({
  open,
  onClose,
  variant,
  label,
  labelledBy,
  testId,
  children,
}: {
  open: boolean;
  onClose: () => void;
  variant: 'palette' | 'sheet';
  label?: string;
  labelledBy?: string;
  testId?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const shape =
    variant === 'palette'
      ? 'mx-auto mt-[max(1rem,8vh)] mb-auto w-[min(40rem,calc(100vw-1.5rem))] max-h-[min(36rem,calc(100dvh-2rem))] rounded-2xl starting:-translate-y-2 starting:scale-[0.98]'
      : 'mx-auto mt-auto mb-0 w-full max-w-full max-h-[calc(100dvh-2rem)] rounded-t-2xl pb-[env(safe-area-inset-bottom)] starting:translate-y-8 sm:mb-auto sm:w-[min(30rem,calc(100vw-2rem))] sm:rounded-2xl sm:pb-0 sm:starting:translate-y-3';

  return (
    // The backdrop click is a pointer shortcut: Escape is the keyboard's way out, and the close buttons are there too.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      // `close` arrives a task after close(): if the sheet was opened again meanwhile, that late event is not a close.
      onClose={() => {
        if (!ref.current?.open) onClose();
      }}
      onCancel={onClose}
      // A click on the backdrop lands on the dialog itself: that closes it, as tapping outside a sheet does.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      aria-label={label}
      aria-labelledby={labelledBy}
      className={`${shape} overflow-hidden border border-border bg-card p-0 text-foreground shadow-2xl shadow-black/40 transition-[opacity,translate,scale] duration-200 ease-out starting:opacity-0 backdrop:bg-black/45 backdrop:backdrop-blur-[3px] reduce-transparency:backdrop:backdrop-blur-none motion-reduce:transition-none`}
      data-testid={testId}
    >
      {open && children}
    </dialog>
  );
}

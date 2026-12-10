/** A short note at the bottom of the screen, with an Undo when what just happened can be taken back. */
export interface Toast {
  readonly id: number;
  readonly message: string;
  /** Takes back what the toast reports; offered as the toast's button. */
  readonly undo?: () => unknown;
}

export interface ToastBus {
  /** Shows a toast in place of the one showing (only the latest can be undone); returns its id. */
  show(message: string, undo?: () => unknown): number;
  /** Hides the toast with `id`, or whichever is showing. */
  dismiss(id?: number): void;
  /** Runs the showing toast's undo, once, and hides it; false when there is nothing to undo. */
  undo(): boolean;
  current(): Toast | undefined;
  subscribe(listener: () => void): () => void;
}

export function createToastBus(): ToastBus {
  let current: Toast | undefined;
  let nextId = 1;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  const bus: ToastBus = {
    show(message, undo) {
      current = { id: nextId++, message, undo };
      notify();
      return current.id;
    },
    dismiss(id) {
      if (!current || (id !== undefined && current.id !== id)) return;
      current = undefined;
      notify();
    },
    undo() {
      const toast = current;
      if (!toast?.undo) return false;
      current = undefined;
      notify();
      // A failed write is reported by the storage banner; here it must not surface as an unhandled rejection.
      const result = toast.undo();
      if (result instanceof Promise) result.catch(() => undefined);
      return true;
    },
    current: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return bus;
}

/** The app's one toast bus: the state layer reports deletions on it, the shell shows them. */
export const toasts = createToastBus();

/** How long a toast stays: long enough to read and reach its button (WCAG 2.2.1), held while hovered or focused. */
export const TOAST_DURATION_MS = 8000;

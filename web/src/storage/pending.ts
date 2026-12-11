/**
 * Counts the store's writes still in flight. A write the browser has been handed and told to commit is kept even if the
 * page goes away (backend.ts), but an operation made of several steps, an import for one, still has steps to place:
 * leaving in the middle would cut it short. The page asks before leaving only while such work has run for a while.
 */
export interface PendingWrites {
  /** Counts the write until it settles, either way, and hands back the same promise. */
  track<T>(write: Promise<T>): Promise<T>;
  /** How many writes are in flight now. */
  readonly count: number;
  /** Calls the listener with `true` when a write starts with none in flight, `false` when the last one settles. */
  watch(listener: (busy: boolean) => void): () => void;
}

export function pendingWrites(): PendingWrites {
  let count = 0;
  const listeners = new Set<(busy: boolean) => void>();
  const tell = (busy: boolean) => {
    for (const listener of listeners) listener(busy);
  };
  const done = () => {
    count -= 1;
    if (count === 0) tell(false);
  };
  return {
    track(write) {
      count += 1;
      if (count === 1) tell(true);
      write.then(done, done);
      return write;
    },
    get count() {
      return count;
    },
    watch(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/**
 * localStorage for the small choices the head script reads (language, theme, the look), kept in memory for the visit
 * when the browser refuses site data (a private window, cookies blocked): there reading or writing it throws, and a
 * choice made would otherwise be dropped on the spot, the language menu doing nothing at all.
 */
const memory = new Map<string, string | null>();

/** What `key` holds: in localStorage, or, where that refuses, what this visit chose. */
export function readStored(
  key: string,
  storage = () => localStorage,
): string | null {
  try {
    return storage().getItem(key);
  } catch {
    return memory.get(key) ?? null;
  }
}

/** Stores `value` under `key`, or removes it with null; in memory for the visit where localStorage refuses. */
export function writeStored(
  key: string,
  value: string | null,
  storage = () => localStorage,
): void {
  try {
    if (value === null) storage().removeItem(key);
    else storage().setItem(key, value);
  } catch {
    memory.set(key, value);
  }
}

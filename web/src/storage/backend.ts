import { latestVersion, type Migration } from './migrations';
import { STORE_NAMES, type StoreName } from './schema';

/** The few operations the store needs; IndexedDB and an in-memory fallback both provide them. */
export interface Backend {
  readonly kind: 'indexeddb' | 'memory';
  get<T>(store: StoreName, key: string): Promise<T | undefined>;
  getAll<T>(store: StoreName): Promise<T[]>;
  getAllByIndex<T>(
    store: StoreName,
    index: string,
    value: string,
  ): Promise<T[]>;
  /** Writes all values in one transaction: all or nothing. */
  put(store: StoreName, ...values: object[]): Promise<void>;
  delete(store: StoreName, ...keys: string[]): Promise<void>;
  clear(...stores: StoreName[]): Promise<void>;
  close(): void;
}

function promisify<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function completion(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('IndexedDB transaction failed'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('IndexedDB transaction aborted'));
  });
}

/**
 * Tells the browser to commit now that every request of the transaction is placed. Left alone, a transaction commits
 * only once the page has handled the result of each of its requests: a page that goes away first (a reload, a closed
 * tab, a followed link) takes the transaction with it, uncommitted, and the write is lost. Once commit() is called the
 * browser finishes the commit on its own, whether the page is still there or not. Without commit() (browsers from
 * before 2021) the transaction still commits by itself, as before.
 */
function commitNow(transaction: IDBTransaction): void {
  if ('commit' in transaction) transaction.commit();
}

export interface OpenDatabaseOptions {
  /** How long an upgrade waits for another tab to let go of the database before it gives up. */
  readonly blockedTimeoutMs?: number;
  /** Called once a newer version, in another tab, asked for the database and this connection let it go. */
  readonly onVersionChange?: () => void;
}

/**
 * Opens the database and runs every migration above the version it was at.
 *
 * An upgrade waits until every other tab has closed its connection. A tab of this code closes its own as soon as a
 * newer version asks (and tells `onVersionChange`), so after an update the new tab opens at once rather than finding
 * the data locked. A tab that never lets go (an older build) fails the open after `blockedTimeoutMs`; should the
 * database open after all, later, that connection is closed again so it does not hold up the next tab in turn.
 */
export function openDatabase(
  factory: IDBFactory,
  name: string,
  migrations: readonly Migration[],
  { blockedTimeoutMs = 3_000, onVersionChange }: OpenDatabaseOptions = {},
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let gaveUp = false;
    let waiting: ReturnType<typeof setTimeout> | undefined;
    const request = factory.open(name, latestVersion(migrations));
    request.onupgradeneeded = (event) => {
      const transaction = request.transaction as IDBTransaction;
      for (const migration of migrations) {
        if (migration.version > event.oldVersion)
          migration.upgrade(request.result, transaction);
      }
    };
    request.onsuccess = () => {
      clearTimeout(waiting);
      const database = request.result;
      if (gaveUp) {
        database.close();
        return;
      }
      database.onversionchange = () => {
        database.close();
        onVersionChange?.();
      };
      resolve(database);
    };
    request.onerror = () => {
      clearTimeout(waiting);
      reject(request.error ?? new Error('IndexedDB open failed'));
    };
    // Fired once, if at all, for a request.
    request.onblocked = () => {
      waiting = setTimeout(() => {
        gaveUp = true;
        reject(new Error('IndexedDB upgrade blocked by another tab'));
      }, blockedTimeoutMs);
    };
  });
}

export function indexedDbBackend(database: IDBDatabase): Backend {
  return {
    kind: 'indexeddb',
    get: <T>(store: StoreName, key: string) =>
      promisify(
        database.transaction(store).objectStore(store).get(key),
      ) as Promise<T | undefined>,
    getAll: <T>(store: StoreName) =>
      promisify(
        database.transaction(store).objectStore(store).getAll(),
      ) as Promise<T[]>,
    getAllByIndex: <T>(store: StoreName, index: string, value: string) =>
      promisify(
        database
          .transaction(store)
          .objectStore(store)
          .index(index)
          .getAll(value),
      ) as Promise<T[]>,
    async put(store, ...values) {
      const transaction = database.transaction(store, 'readwrite');
      const objectStore = transaction.objectStore(store);
      for (const value of values) objectStore.put(value);
      commitNow(transaction);
      await completion(transaction);
    },
    async delete(store, ...keys) {
      const transaction = database.transaction(store, 'readwrite');
      for (const key of keys) transaction.objectStore(store).delete(key);
      commitNow(transaction);
      await completion(transaction);
    },
    async clear(...stores) {
      const transaction = database.transaction(stores, 'readwrite');
      for (const store of stores) transaction.objectStore(store).clear();
      commitNow(transaction);
      await completion(transaction);
    },
    close: () => database.close(),
  };
}

const KEY_PATHS: Record<StoreName, string> = {
  settings: 'key',
  pools: 'id',
  sessions: 'id',
  rolls: 'id',
  dice: 'id',
  players: 'id',
  skins: 'id',
  sets: 'id',
  photos: 'id',
};

/** Keeps everything in memory for this visit: what the app falls back to when IndexedDB is unavailable. */
export function memoryBackend(): Backend {
  const stores = new Map<StoreName, Map<string, object>>(
    STORE_NAMES.map((name) => [name, new Map()]),
  );
  const storeOf = (name: StoreName) => stores.get(name) as Map<string, object>;
  const copy = <T>(value: T): T => structuredClone(value);
  return {
    kind: 'memory',
    get: <T>(store: StoreName, key: string) =>
      Promise.resolve(copy(storeOf(store).get(key)) as T | undefined),
    getAll: <T>(store: StoreName) =>
      Promise.resolve([...storeOf(store).values()].map(copy) as T[]),
    getAllByIndex: <T>(store: StoreName, index: string, value: string) =>
      Promise.resolve(
        [...storeOf(store).values()]
          .filter((item) => (item as Record<string, unknown>)[index] === value)
          .map(copy) as T[],
      ),
    put(store, ...values) {
      for (const value of values) {
        storeOf(store).set(
          (value as Record<string, string>)[KEY_PATHS[store]],
          copy(value),
        );
      }
      return Promise.resolve();
    },
    delete(store, ...keys) {
      for (const key of keys) storeOf(store).delete(key);
      return Promise.resolve();
    },
    clear(...names) {
      for (const name of names) storeOf(name).clear();
      return Promise.resolve();
    },
    close: () => undefined,
  };
}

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

/** Opens the database and runs every migration above the version it was at. */
export function openDatabase(
  factory: IDBFactory,
  name: string,
  migrations: readonly Migration[],
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(name, latestVersion(migrations));
    request.onupgradeneeded = (event) => {
      const transaction = request.transaction as IDBTransaction;
      for (const migration of migrations) {
        if (migration.version > event.oldVersion)
          migration.upgrade(request.result, transaction);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('IndexedDB open failed'));
    request.onblocked = () =>
      reject(new Error('IndexedDB upgrade blocked by another tab'));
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
      await completion(transaction);
    },
    async delete(store, ...keys) {
      const transaction = database.transaction(store, 'readwrite');
      for (const key of keys) transaction.objectStore(store).delete(key);
      await completion(transaction);
    },
    async clear(...stores) {
      const transaction = database.transaction(stores, 'readwrite');
      for (const store of stores) transaction.objectStore(store).clear();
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

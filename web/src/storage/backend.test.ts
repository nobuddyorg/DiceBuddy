import { afterEach, describe, expect, it, vi } from 'vitest';

import { indexedDbBackend, memoryBackend, openDatabase } from './backend';
import { MIGRATIONS } from './migrations';

/** Lets every queued promise reaction run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A stand-in for a request or transaction that the test finishes by hand. */
type Pending = Record<string, unknown> & {
  error: DOMException | null;
  [handler: `on${string}`]: (() => void) | undefined;
};

/** An IDBDatabase stand-in: every transaction and request is handed to the test to finish. `log` records the calls. */
function fakeDatabase({ canCommit = false } = {}) {
  const log: string[] = [];
  const transactions: Pending[] = [];
  const requests: Pending[] = [];
  const request = (): Pending => {
    const pending = { error: null } as Pending;
    requests.push(pending);
    return pending;
  };
  const objectStore = {
    get: request,
    getAll: request,
    index: () => ({ getAll: request }),
    put: () => void log.push('put'),
    delete: () => void log.push('delete'),
    clear: () => void log.push('clear'),
  };
  const database = {
    transaction: () => {
      const transaction: Pending = {
        error: null,
        objectStore: () => objectStore,
      };
      if (canCommit) transaction.commit = () => void log.push('commit');
      transactions.push(transaction);
      return transaction;
    },
    close: () => undefined,
  } as unknown as IDBDatabase;
  return { database, transactions, requests, log };
}

describe('IndexedDB backend', () => {
  it('settles a request with its result or its error', async () => {
    const { database, requests } = fakeDatabase();
    const backend = indexedDbBackend(database);

    const found = backend.get('pools', 'a');
    Object.assign(requests[0], { result: { id: 'a' } });
    requests[0].onsuccess?.();
    await expect(found).resolves.toEqual({ id: 'a' });

    const failed = backend.getAll('pools');
    requests[1].error = new DOMException('broken', 'UnknownError');
    requests[1].onerror?.();
    await expect(failed).rejects.toThrow('broken');

    const unexplained = backend.getAllByIndex('rolls', 'sessionId', 's');
    requests[2].onerror?.();
    await expect(unexplained).rejects.toThrow('IndexedDB request failed');
  });

  it('finishes a write only when its transaction completes', async () => {
    const { database, transactions } = fakeDatabase();
    const backend = indexedDbBackend(database);
    let done = false;
    const write = backend.put('pools', { id: 'a' }).then(() => {
      done = true;
    });
    await settle();
    expect(done).toBe(false);
    transactions[0].oncomplete?.();
    await write;
    expect(done).toBe(true);
  });

  it('commits a write as soon as its requests are placed, not after the page has handled their results', async () => {
    const { database, transactions, log } = fakeDatabase({ canCommit: true });
    const backend = indexedDbBackend(database);
    const writes = [
      backend.put('rolls', { id: 'a' }, { id: 'b' }),
      backend.delete('rolls', 'a'),
      backend.clear('rolls', 'players'),
    ];
    // Committed in the same task, before the page could be gone.
    expect(log).toEqual([
      'put',
      'put',
      'commit',
      'delete',
      'commit',
      'clear',
      'clear',
      'commit',
    ]);
    for (const transaction of transactions) transaction.oncomplete?.();
    await Promise.all(writes);
  });

  it('leaves the commit to the browser where transactions cannot be committed by hand', async () => {
    const { database, transactions, log } = fakeDatabase();
    const backend = indexedDbBackend(database);
    const writes = [
      backend.put('rolls', { id: 'a' }),
      backend.delete('rolls', 'a'),
      backend.clear('rolls'),
    ];
    expect(log).toEqual(['put', 'delete', 'clear']);
    for (const transaction of transactions) transaction.oncomplete?.();
    await Promise.all(writes);
  });

  it('fails a write whose transaction fails or aborts', async () => {
    const { database, transactions } = fakeDatabase();
    const backend = indexedDbBackend(database);

    const failed = backend.delete('rolls', 'r1');
    transactions[0].error = new DOMException('full', 'QuotaExceededError');
    transactions[0].onerror?.();
    await expect(failed).rejects.toThrow('full');

    const unexplained = backend.clear('rolls');
    transactions[1].onerror?.();
    await expect(unexplained).rejects.toThrow('IndexedDB transaction failed');

    const aborted = backend.put('rolls', { id: 'r' });
    transactions[2].error = new DOMException('gone', 'AbortError');
    transactions[2].onabort?.();
    await expect(aborted).rejects.toThrow('gone');

    const abortedQuietly = backend.put('rolls', { id: 'r' });
    transactions[3].onabort?.();
    await expect(abortedQuietly).rejects.toThrow(
      'IndexedDB transaction aborted',
    );
  });

  it('reports why the database did not open', async () => {
    const refusing = (error: DOMException | null) =>
      ({
        open() {
          const request = { error } as unknown as IDBOpenDBRequest;
          queueMicrotask(() => {
            request.onerror?.(new Event('error'));
          });
          return request;
        },
      }) as unknown as IDBFactory;
    await expect(
      openDatabase(refusing(new DOMException('denied')), 'x', MIGRATIONS),
    ).rejects.toThrow('denied');
    await expect(openDatabase(refusing(null), 'x', MIGRATIONS)).rejects.toThrow(
      'IndexedDB open failed',
    );
  });
});

/** An open request the test drives by hand, and a database stand-in that records whether it was closed. */
function scriptedOpen() {
  const database = {
    closed: false,
    close() {
      database.closed = true;
    },
    onversionchange: null as (() => void) | null,
  };
  const request = { result: database, error: null } as unknown as Record<
    'onsuccess' | 'onerror' | 'onblocked',
    () => void
  >;
  const factory = { open: () => request } as unknown as IDBFactory;
  return { request, database, factory };
}

describe('opening while another tab holds the database', () => {
  afterEach(() => vi.useRealTimers());

  it('waits three seconds by default for the other tab, then gives up', async () => {
    vi.useFakeTimers();
    const { request, factory } = scriptedOpen();
    let outcome = 'pending';
    openDatabase(factory, 'x', MIGRATIONS).catch((error: Error) => {
      outcome = error.message;
    });
    request.onblocked();
    await vi.advanceTimersByTimeAsync(2_999);
    expect(outcome).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(outcome).toBe('IndexedDB upgrade blocked by another tab');
  });

  it('closes a connection that comes after it gave up, and takes no further part', async () => {
    vi.useFakeTimers();
    const { request, database, factory } = scriptedOpen();
    const onVersionChange = vi.fn();
    const opened = openDatabase(factory, 'x', MIGRATIONS, {
      blockedTimeoutMs: 10,
      onVersionChange,
    });
    const refused = expect(opened).rejects.toThrow('blocked');
    request.onblocked();
    await vi.advanceTimersByTimeAsync(10);
    await refused;
    request.onsuccess();
    expect(database.closed).toBe(true);
    expect(database.onversionchange).toBeNull();
  });

  it('stops waiting once the database opens or fails', async () => {
    vi.useFakeTimers();
    const opens = scriptedOpen();
    const opened = openDatabase(opens.factory, 'x', MIGRATIONS);
    opens.request.onblocked();
    expect(vi.getTimerCount()).toBe(1);
    opens.request.onsuccess();
    await expect(opened).resolves.toBe(opens.database);
    expect(vi.getTimerCount()).toBe(0);

    const fails = scriptedOpen();
    const failed = openDatabase(fails.factory, 'x', MIGRATIONS);
    fails.request.onblocked();
    fails.request.onerror();
    await expect(failed).rejects.toThrow('IndexedDB open failed');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('lets go of the database when a newer version asks, told or not', async () => {
    const { request, database, factory } = scriptedOpen();
    const opened = openDatabase(factory, 'x', MIGRATIONS);
    request.onsuccess();
    await opened;
    expect(() => database.onversionchange?.()).not.toThrow();
    expect(database.closed).toBe(true);
  });
});

describe('memory backend', () => {
  it('keeps every record under its own key', async () => {
    const backend = memoryBackend();
    await backend.put('pools', { id: 'a', name: 'A' }, { id: 'b', name: 'B' });
    await backend.put('dice', { id: 'x' }, { id: 'y' });
    await backend.put('settings', { key: 'k', value: 1 });
    expect(await backend.getAll('pools')).toHaveLength(2);
    expect(await backend.getAll('dice')).toHaveLength(2);
    expect(await backend.get('settings', 'k')).toEqual({ key: 'k', value: 1 });
  });
});

import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';

import { standardDie } from '@/engine/dice';

import { openDatabase } from './backend';
import {
  ImportError,
  MIGRATIONS,
  upgradeExport,
  type Migration,
} from './migrations';
import {
  DEFAULT_FEATURES,
  DEFAULT_SETTINGS,
  type RollRecord,
  type SessionRecord,
  type Settings,
} from './schema';
import {
  isQuotaError,
  openStore,
  requestPersistence,
  type Store,
} from './store';

const session = (id: string, createdAt = 1): SessionRecord => ({
  id,
  name: `Session ${id}`,
  createdAt,
  kind: 'play',
  passAndPlay: false,
});

const roll = (id: string, sessionId: string, time: number): RollRecord => ({
  id,
  sessionId,
  time,
  pool: { entries: [{ die: standardDie(6), count: 2 }] },
  dice: [
    { dieId: 'd6', faceIndex: 2, face: 3 },
    { dieId: 'd6', faceIndex: 4, face: 5 },
  ],
  total: 8,
  source: 'digital',
  hidden: false,
});

async function exercise(store: Store) {
  expect(await store.readSettings()).toEqual(DEFAULT_SETTINGS);
  await store.writeSettings({
    ...DEFAULT_SETTINGS,
    sound: false,
    lastPool: '3d6',
  });
  expect(await store.readSettings()).toMatchObject({
    sound: false,
    lastPool: '3d6',
  });

  await store.saveSession(session('b', 2));
  await store.saveSession(session('a', 1));
  expect((await store.listSessions()).map((s) => s.id)).toEqual(['a', 'b']);

  await store.saveRoll(roll('r2', 'a', 20));
  await store.saveRoll(roll('r1', 'a', 10));
  await store.saveRoll(roll('r3', 'b', 30));
  expect((await store.listRolls('a')).map((r) => r.id)).toEqual(['r1', 'r2']);
  expect((await store.listAllRolls()).map((r) => r.id)).toEqual([
    'r1',
    'r2',
    'r3',
  ]);
  // Every result references the die it came from.
  expect((await store.listRolls('a'))[0].dice[0].dieId).toBe('d6');

  await store.savePlayer({
    id: 'p2',
    sessionId: 'a',
    name: 'Bo',
    colour: '#000',
    order: 2,
  });
  await store.savePlayer({
    id: 'p1',
    sessionId: 'a',
    name: 'Al',
    colour: '#fff',
    order: 1,
  });
  expect((await store.listPlayers('a')).map((p) => p.name)).toEqual([
    'Al',
    'Bo',
  ]);
  expect(await store.listAllPlayers()).toHaveLength(2);

  await store.saveDie({
    id: 'named:red',
    name: 'Red',
    colour: '#f00',
    faces: [1, 2, 3],
    createdAt: 1,
    jailed: false,
  });
  expect(await store.listDice()).toHaveLength(1);
  await store.savePool({
    id: 'fav',
    name: 'Fireball',
    notation: '8d6',
    createdAt: 1,
  });
  expect((await store.listPools())[0].notation).toBe('8d6');

  await store.deleteRoll('r2');
  await store.deleteSession('a');
  expect((await store.listSessions()).map((s) => s.id)).toEqual(['b']);
  expect((await store.listAllRolls()).map((r) => r.id)).toEqual(['r3']);
  expect(await store.listAllPlayers()).toHaveLength(0);

  const exported = await store.exportAll(99);
  expect(exported).toMatchObject({
    app: 'DiceBuddy',
    schemaVersion: 1,
    exportedAt: 99,
  });
  await store.deleteDie('named:red');
  await store.deletePool('fav');
  await store.clearAll();
  expect(await store.listSessions()).toEqual([]);
  expect(await store.readSettings()).toEqual(DEFAULT_SETTINGS);

  await store.importAll(JSON.parse(JSON.stringify(exported)), 'replace');
  expect(await store.exportAll(99)).toEqual(exported);
  await store.saveSession(session('c', 3));
  await store.importAll(exported, 'merge');
  expect((await store.listSessions()).map((s) => s.id)).toEqual(['b', 'c']);
  await store.importAll(exported, 'replace');
  expect((await store.listSessions()).map((s) => s.id)).toEqual(['b']);
  store.close();
}

describe('store', () => {
  it('reads and writes everything through IndexedDB', async () => {
    const store = await openStore({ indexedDB: new IDBFactory() });
    expect(store.kind).toBe('indexeddb');
    await exercise(store);
  });

  it('falls back to memory when IndexedDB is missing', async () => {
    const store = await openStore({ indexedDB: undefined });
    expect(store.kind).toBe('memory');
    await exercise(store);
  });

  it('falls back to memory when IndexedDB refuses to open', async () => {
    const broken = {
      open() {
        const request = {} as IDBOpenDBRequest;
        queueMicrotask(() => {
          request.onerror?.(new Event('error'));
        });
        return request;
      },
    } as unknown as IDBFactory;
    expect((await openStore({ indexedDB: broken })).kind).toBe('memory');
  });

  it('reports an upgrade blocked by another tab', async () => {
    const factory = new IDBFactory();
    const first = await openDatabase(factory, 'blocked', MIGRATIONS);
    first.onversionchange = () => undefined;
    const next: Migration = {
      version: 2,
      upgrade: () => undefined,
      upgradeExport: (data) => data,
    };
    await expect(
      openDatabase(factory, 'blocked', [...MIGRATIONS, next]),
    ).rejects.toThrow('blocked');
    first.close();
  });

  it('memory store hands out copies, not its own objects', async () => {
    const store = await openStore({ indexedDB: undefined });
    await store.saveSession(session('x'));
    const [loaded] = await store.listSessions();
    (loaded as { name: string }).name = 'changed';
    expect((await store.listSessions())[0].name).toBe('Session x');
  });
});

/** A test-only version 2: sessions gain a `note` (empty for old ones) and an index by kind. */
const version2: Migration = {
  version: 2,
  upgrade(_database, transaction) {
    const sessions = transaction.objectStore('sessions');
    sessions.createIndex('kind', 'kind');
    const cursorRequest = sessions.openCursor();
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result;
      if (!cursor) return;
      cursor.update({ ...(cursor.value as object), note: '' });
      cursor.continue();
    };
  },
  upgradeExport: (data) => ({
    ...data,
    sessions: (data.sessions as object[]).map((s) => ({ ...s, note: '' })),
  }),
};

describe('migrations', () => {
  it('migrates a version 1 database to version 2 without losing data', async () => {
    const factory = new IDBFactory();
    const v1 = await openStore({ indexedDB: factory, name: 'migrate' });
    await v1.saveSession(session('old'));
    await v1.saveRoll(roll('r', 'old', 1));
    v1.close();

    const migrations = [...MIGRATIONS, version2];
    const v2 = await openStore({
      indexedDB: factory,
      name: 'migrate',
      migrations,
    });
    expect(await v2.listSessions()).toEqual([{ ...session('old'), note: '' }]);
    expect(await v2.listRolls('old')).toHaveLength(1);
    v2.close();

    const database = await openDatabase(factory, 'migrate', migrations);
    expect(database.version).toBe(2);
    expect([
      ...database.transaction('sessions').objectStore('sessions').indexNames,
    ]).toContain('kind');
    database.close();
  });

  it('upgrades an old export on import', async () => {
    const v1 = await openStore({ indexedDB: new IDBFactory() });
    await v1.saveSession(session('s'));
    const exported = await v1.exportAll(1);
    const v2 = await openStore({
      indexedDB: new IDBFactory(),
      migrations: [...MIGRATIONS, version2],
    });
    const imported = await v2.importAll(exported, 'replace');
    expect(imported.schemaVersion).toBe(2);
    expect(await v2.listSessions()).toEqual([{ ...session('s'), note: '' }]);
  });

  it('refuses files that are not DiceBuddy exports, too new, or broken', () => {
    expect(() => upgradeExport(null)).toThrow(ImportError);
    expect(() => upgradeExport({ app: 'Other' })).toThrow('notDiceBuddy');
    expect(() =>
      upgradeExport({ app: 'DiceBuddy', schemaVersion: 99 }),
    ).toThrow('tooNew');
    expect(() =>
      upgradeExport({ app: 'DiceBuddy', schemaVersion: 'one' }),
    ).toThrow('malformed');
    expect(() =>
      upgradeExport({ app: 'DiceBuddy', schemaVersion: 1, pools: [] }),
    ).toThrow('malformed');
    expect(() =>
      upgradeExport({
        app: 'DiceBuddy',
        schemaVersion: 1,
        pools: [],
        sessions: [],
        rolls: [],
        dice: [],
        players: [],
      }),
    ).toThrow('malformed');
  });
});

/** Settings as the version before the feature switches stored them. */
const withoutFeatures = (settings: Settings) =>
  Object.fromEntries(
    Object.entries(settings).filter(([key]) => key !== 'features'),
  );

describe('feature switches', () => {
  const pool = { id: 'fav', name: 'Fireball', notation: '8d6', createdAt: 1 };

  it('keeps the extras someone already used on when their settings predate the switches', async () => {
    const factory = new IDBFactory();
    const store = await openStore({ indexedDB: factory, name: 'old-user' });
    await store.savePool(pool);
    await store.saveSession(session('s'));
    await store.saveRoll({ ...roll('r', 's', 1), hidden: true });
    // Written by the version before the switches: no `features`.
    await store.writeSettings(
      withoutFeatures({ ...DEFAULT_SETTINGS, lastPool: '3d6' }) as Settings,
    );

    const settings = await store.readSettings();
    expect(settings.lastPool).toBe('3d6');
    expect(settings.features).toEqual({
      ...DEFAULT_FEATURES,
      favourites: true,
      hiddenRolls: true,
    });
    store.close();

    // Worked out once and stored: deleting the favourite later does not switch the extra off again.
    const reopened = await openStore({ indexedDB: factory, name: 'old-user' });
    await reopened.deletePool('fav');
    expect((await reopened.readSettings()).features.favourites).toBe(true);
    reopened.close();
  });

  it('gives a first visit every extra off', async () => {
    const store = await openStore({ indexedDB: new IDBFactory() });
    expect((await store.readSettings()).features).toEqual(DEFAULT_FEATURES);
  });

  it('keeps the switches through an export and an import', async () => {
    const store = await openStore({ indexedDB: new IDBFactory() });
    await store.writeSettings({
      ...DEFAULT_SETTINGS,
      features: { ...DEFAULT_FEATURES, learn: true },
    });
    const exported = await store.exportAll(1);
    expect(exported.settings.features.learn).toBe(true);
    await store.clearAll();
    await store.importAll(exported, 'replace');
    expect((await store.readSettings()).features).toEqual({
      ...DEFAULT_FEATURES,
      learn: true,
    });
  });

  it('works the switches out from an export made before they existed', async () => {
    const store = await openStore({ indexedDB: new IDBFactory() });
    await store.importAll(
      {
        app: 'DiceBuddy',
        schemaVersion: 1,
        exportedAt: 1,
        settings: withoutFeatures(DEFAULT_SETTINGS),
        pools: [pool],
        sessions: [],
        rolls: [],
        dice: [],
        players: [],
      },
      'replace',
    );
    expect((await store.readSettings()).features).toEqual({
      ...DEFAULT_FEATURES,
      favourites: true,
    });
  });

  it('switches on what merged data needs and keeps what is on', async () => {
    const store = await openStore({ indexedDB: new IDBFactory() });
    await store.writeSettings({
      ...DEFAULT_SETTINGS,
      features: { ...DEFAULT_FEATURES, learn: true },
    });
    await store.importAll(
      {
        app: 'DiceBuddy',
        schemaVersion: 1,
        exportedAt: 1,
        settings: DEFAULT_SETTINGS,
        pools: [pool],
        sessions: [],
        rolls: [],
        dice: [],
        players: [],
      },
      'merge',
    );
    expect((await store.readSettings()).features).toEqual({
      ...DEFAULT_FEATURES,
      learn: true,
      favourites: true,
    });
  });
});

describe('persistence and quota', () => {
  it('asks for persistent storage', async () => {
    expect(await requestPersistence(undefined)).toBe(false);
    expect(
      await requestPersistence({
        persisted: () => Promise.resolve(true),
        persist: () => Promise.resolve(false),
      }),
    ).toBe(true);
    expect(
      await requestPersistence({
        persisted: () => Promise.resolve(false),
        persist: () => Promise.resolve(true),
      }),
    ).toBe(true);
    expect(
      await requestPersistence({
        persisted: () => Promise.reject(new Error('no')),
        persist: () => Promise.resolve(true),
      }),
    ).toBe(false);
  });

  it('recognises a full quota', () => {
    expect(isQuotaError(new DOMException('full', 'QuotaExceededError'))).toBe(
      true,
    );
    expect(isQuotaError(new Error('other'))).toBe(false);
  });
});

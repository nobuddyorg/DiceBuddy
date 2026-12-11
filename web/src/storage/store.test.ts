import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { standardDie } from '@/engine/dice';

import { openDatabase } from './backend';
import {
  ImportError,
  latestVersion,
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
    schemaVersion: 2,
    exportedAt: 99,
    sets: [],
  });
  expect(exported).not.toHaveProperty('photos');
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
      version: latestVersion(MIGRATIONS) + 1,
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

/** A test-only next version: sessions gain a `note` (empty for old ones) and an index by kind. */
const NEXT = latestVersion(MIGRATIONS) + 1;
const nextVersion: Migration = {
  version: NEXT,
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
  it('migrates the current database to the next version without losing data', async () => {
    const factory = new IDBFactory();
    const v1 = await openStore({ indexedDB: factory, name: 'migrate' });
    await v1.saveSession(session('old'));
    await v1.saveRoll(roll('r', 'old', 1));
    v1.close();

    const migrations = [...MIGRATIONS, nextVersion];
    const v2 = await openStore({
      indexedDB: factory,
      name: 'migrate',
      migrations,
    });
    expect(await v2.listSessions()).toEqual([{ ...session('old'), note: '' }]);
    expect(await v2.listRolls('old')).toHaveLength(1);
    v2.close();

    const database = await openDatabase(factory, 'migrate', migrations);
    expect(database.version).toBe(NEXT);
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
      migrations: [...MIGRATIONS, nextVersion],
    });
    const imported = await v2.importAll(exported, 'replace');
    expect(imported.schemaVersion).toBe(NEXT);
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

describe('feature switches, once they exist', () => {
  it('are not worked out from the data again: a switch the stored settings lack takes its default', async () => {
    const store = await openStore({ indexedDB: new IDBFactory() });
    await store.savePool({
      id: 'fav',
      name: 'Fireball',
      notation: '8d6',
      createdAt: 1,
    });
    // Stored by a version that had the switches, but not yet the favourites one.
    await store.writeSettings({
      ...DEFAULT_SETTINGS,
      features: { learn: true },
    } as unknown as Settings);
    expect((await store.readSettings()).features).toEqual({
      ...DEFAULT_FEATURES,
      learn: true,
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

describe('store details', () => {
  it('deletes single pools, rolls, dice and players', async () => {
    const store = await openStore({ indexedDB: new IDBFactory() });
    await store.savePool({ id: 'p', name: 'P', notation: '2d6', createdAt: 1 });
    await store.saveRoll(roll('r', 's', 1));
    await store.saveDie({
      id: 'named:red',
      name: 'Red',
      colour: '#f00',
      faces: [1, 2],
      createdAt: 1,
      jailed: false,
    });
    await store.savePlayer({
      id: 'a',
      sessionId: 's',
      name: 'Al',
      colour: '#000',
      order: 1,
    });
    await store.deletePool('p');
    await store.deleteRoll('r');
    await store.deleteDie('named:red');
    await store.deletePlayer('a');
    expect(await store.listPools()).toEqual([]);
    expect(await store.listAllRolls()).toEqual([]);
    expect(await store.listDice()).toEqual([]);
    expect(await store.listAllPlayers()).toEqual([]);
    store.close();
  });

  it('saves several rolls in one write', async () => {
    const store = await openStore({ indexedDB: new IDBFactory() });
    await store.saveRolls([roll('r2', 's', 2), roll('r1', 's', 1)]);
    expect((await store.listRolls('s')).map((r) => r.id)).toEqual(['r1', 'r2']);
    await store.saveRolls([]);
    expect(await store.listAllRolls()).toHaveLength(2);
    store.close();
  });

  it('counts every write while it is in flight, an import or a session delete as one', async () => {
    const store = await openStore({ indexedDB: new IDBFactory() });
    const exported = await store.exportAll(1);
    const heard: boolean[] = [];
    store.pending.watch((busy) => heard.push(busy));
    const die = {
      id: 'named:red',
      name: 'Red',
      colour: '#f00',
      faces: [1, 2],
      createdAt: 1,
      jailed: false,
    };
    const player = {
      id: 'a',
      sessionId: 's',
      name: 'Al',
      colour: '#000',
      order: 1,
    };
    const writes: [string, () => Promise<unknown>][] = [
      ['writeSettings', () => store.writeSettings(DEFAULT_SETTINGS)],
      [
        'savePool',
        () =>
          store.savePool({ id: 'p', name: 'P', notation: '2d6', createdAt: 1 }),
      ],
      ['deletePool', () => store.deletePool('p')],
      ['saveSession', () => store.saveSession(session('s'))],
      ['saveRoll', () => store.saveRoll(roll('r', 's', 1))],
      ['saveRolls', () => store.saveRolls([roll('q', 's', 2)])],
      ['deleteRoll', () => store.deleteRoll('q')],
      ['saveDie', () => store.saveDie(die)],
      ['deleteDie', () => store.deleteDie(die.id)],
      ['savePlayer', () => store.savePlayer(player)],
      ['deletePlayer', () => store.deletePlayer('a')],
      ['deleteSession', () => store.deleteSession('s')],
      ['importAll', () => store.importAll(exported, 'merge')],
      ['clearAll', () => store.clearAll()],
    ];
    for (const [name, start] of writes) {
      const write = start();
      expect(store.pending.count, name).toBe(1);
      await write;
      expect(store.pending.count, name).toBe(0);
    }
    expect(heard).toEqual(writes.flatMap(() => [true, false]));
    store.close();
  });

  it('counts a failed import until it has failed', async () => {
    const store = await openStore({ indexedDB: undefined });
    const failed = store.importAll({ app: 'Other' }, 'replace');
    expect(store.pending.count).toBe(1);
    await expect(failed).rejects.toThrow();
    expect(store.pending.count).toBe(0);
  });

  it('keeps its data in the "dicebuddy" database, settings under "settings"', async () => {
    const factory = new IDBFactory();
    const store = await openStore({ indexedDB: factory });
    await store.writeSettings({ ...DEFAULT_SETTINGS, lastPool: '4d6' });
    store.close();
    expect(
      (await factory.databases()).map((database) => database.name),
    ).toEqual(['dicebuddy']);
    const database = await openDatabase(factory, 'dicebuddy', MIGRATIONS);
    const stored = await new Promise((resolve) => {
      const request = database
        .transaction('settings')
        .objectStore('settings')
        .get('settings');
      request.onsuccess = () => resolve(request.result);
    });
    expect(stored).toMatchObject({ value: { lastPool: '4d6' } });
    // Rolls are indexed by time as well as by session.
    const rolls = database.transaction('rolls').objectStore('rolls');
    expect(rolls.index('time').keyPath).toBe('time');
    expect(rolls.index('sessionId').keyPath).toBe('sessionId');
    database.close();
  });
});

describe('export validation details', () => {
  const valid = {
    app: 'DiceBuddy',
    schemaVersion: 1,
    settings: {},
    pools: [],
    sessions: [],
    rolls: [],
    dice: [],
    players: [],
  };

  /** The same, as this version writes it. */
  const current = { ...valid, schemaVersion: 2, sets: [] };

  it('accepts a complete current export as it is', () => {
    expect(upgradeExport(current)).toEqual(current);
  });

  it('brings a version 1 export up to date: no sets yet', () => {
    expect(upgradeExport(valid)).toEqual(current);
    // Version 1 is the first: there is nothing older to bring up to it.
    expect(MIGRATIONS[0].upgradeExport(valid)).toBe(valid);
  });

  it('keeps a list of photos, and leaves out anything else in their place', () => {
    const photos = [{ id: 'named:a', type: 'image/jpeg', data: 'AA==' }];
    expect(upgradeExport({ ...current, photos })).toEqual({
      ...current,
      photos,
    });
    for (const photos of [undefined, null, 'none', { id: 'x' }]) {
      const raw = { ...current, photos };
      expect(upgradeExport(raw)).toEqual(current);
      // The file as read is left as it was.
      expect(raw).toHaveProperty('photos');
    }
  });

  it('refuses anything but an object from DiceBuddy', () => {
    for (const raw of [undefined, 'DiceBuddy', 42])
      expect(() => upgradeExport(raw)).toThrow('notDiceBuddy');
  });

  it('refuses a schema version that is not a whole number from 1', () => {
    for (const schemaVersion of ['1', 1.5, 0, -1])
      expect(() => upgradeExport({ ...valid, schemaVersion })).toThrow(
        'malformed',
      );
  });

  it('refuses an export with any list or the settings missing', () => {
    for (const list of ['pools', 'sessions', 'rolls', 'dice', 'players'])
      expect(() => upgradeExport({ ...valid, [list]: {} })).toThrow(
        'malformed',
      );
    expect(() => upgradeExport({ ...current, sets: {} })).toThrow('malformed');
    const withoutSets: Record<string, unknown> = { ...current };
    delete withoutSets.sets;
    expect(() => upgradeExport(withoutSets)).toThrow('malformed');
    expect(() => upgradeExport({ ...valid, settings: null })).toThrow(
      'malformed',
    );
    expect(() => upgradeExport({ ...valid, settings: 'on' })).toThrow(
      'malformed',
    );
  });

  it('runs only the migrations above the export’s version', () => {
    const ran: number[] = [];
    const step = (version: number): Migration => ({
      version,
      upgrade: () => undefined,
      upgradeExport: (data) => {
        ran.push(version);
        return data;
      },
    });
    const migrations = [MIGRATIONS[0], step(2), step(3)];
    expect(upgradeExport(current, migrations)).toEqual({
      ...current,
      schemaVersion: 3,
    });
    expect(ran).toEqual([3]);
  });
});

describe('persistence and quota details', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not ask where the browser cannot persist', async () => {
    vi.stubGlobal('navigator', undefined);
    expect(await requestPersistence()).toBe(false);
    expect(
      await requestPersistence({
        persisted: () => Promise.resolve(true),
      } as unknown as StorageManager),
    ).toBe(false);
  });

  it('goes by the error name, and by the legacy code 22', () => {
    const withCode = (name: string, code: number) => {
      const error = new DOMException('full', name);
      Object.defineProperty(error, 'code', { value: code });
      return error;
    };
    expect(isQuotaError(withCode('QuotaExceededError', 0))).toBe(true);
    expect(isQuotaError(withCode('NS_ERROR_DOM_QUOTA_REACHED', 22))).toBe(true);
    expect(isQuotaError(new DOMException('gone', 'NotFoundError'))).toBe(false);
    const lookalike = Object.assign(new Error('full'), {
      name: 'QuotaExceededError',
      code: 22,
    });
    expect(isQuotaError(lookalike)).toBe(false);
  });
});

describe('the dice collection', () => {
  const die = (id: string, setId?: string) => ({
    id,
    name: id,
    colour: '#f00',
    faces: [1, 2, 3, 4, 5, 6],
    createdAt: 1,
    jailed: false,
    material: 'resin',
    origin: 'A gift',
    ...(setId ? { setId } : {}),
  });
  const set = (id: string, createdAt = 1) => ({
    id,
    name: id,
    colour: '#00f',
    createdAt,
  });
  const photo = (id: string, bytes: number[]) => ({
    id,
    blob: new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }),
    width: 4,
    height: 3,
  });
  const bytesOf = async (blob: Blob | undefined) =>
    blob ? [...new Uint8Array(await blob.arrayBuffer())] : undefined;

  for (const backend of ['indexeddb', 'memory'] as const) {
    const open = () =>
      openStore({
        indexedDB: backend === 'indexeddb' ? new IDBFactory() : undefined,
      });

    it(`keeps sets, the dice in them and their photos (${backend})`, async () => {
      const store = await open();
      await store.saveSet(set('set:b', 2));
      await store.saveSet(set('set:a', 1));
      expect((await store.listSets()).map((s) => s.id)).toEqual([
        'set:a',
        'set:b',
      ]);
      await store.saveDie(die('named:x', 'set:a'));
      await store.saveDie(die('named:y'));
      await store.savePhoto(photo('named:x', [1, 2, 3]));
      await store.savePhoto(photo('set:a', [4]));
      const stored = await store.getPhoto('named:x');
      expect(stored).toMatchObject({ id: 'named:x', width: 4, height: 3 });
      expect(stored?.blob.type).toBe('image/jpeg');
      expect(await bytesOf(stored?.blob)).toEqual([1, 2, 3]);

      // A deleted die takes its photo along.
      await store.deleteDie('named:x');
      expect(await store.getPhoto('named:x')).toBeUndefined();
      await store.deletePhoto('set:a');
      expect(await store.getPhoto('set:a')).toBeUndefined();
      store.close();
    });

    it(`keeps the dice of a deleted set, as single dice (${backend})`, async () => {
      const store = await open();
      await store.saveSet(set('set:a'));
      await store.saveSet(set('set:b'));
      await store.saveDie(die('named:x', 'set:a'));
      await store.saveDie(die('named:y', 'set:b'));
      await store.savePhoto(photo('set:a', [1]));
      await store.deleteSet('set:a');
      expect((await store.listSets()).map((s) => s.id)).toEqual(['set:b']);
      const dice = await store.listDice();
      expect(dice.find((d) => d.id === 'named:x')).toEqual(die('named:x'));
      expect(dice.find((d) => d.id === 'named:y')?.setId).toBe('set:b');
      expect(await store.getPhoto('set:a')).toBeUndefined();
      store.close();
    });

    it(`exports photos only when asked, as base64, and imports them back (${backend})`, async () => {
      const store = await open();
      await store.saveSet(set('set:a'));
      await store.saveDie(die('named:x', 'set:a'));
      await store.savePhoto(photo('named:x', [0, 255, 7]));
      const plain = await store.exportAll(5);
      expect(plain).not.toHaveProperty('photos');
      expect(plain.sets).toEqual([set('set:a')]);
      expect(plain.dice).toEqual([die('named:x', 'set:a')]);
      const full = await store.exportAll(5, { photos: true });
      expect(full.photos).toEqual([
        {
          id: 'named:x',
          type: 'image/jpeg',
          width: 4,
          height: 3,
          data: 'AP8H',
        },
      ]);

      // Through JSON, as a file would go, into an empty store.
      await store.clearAll();
      await store.importAll(JSON.parse(JSON.stringify(full)), 'replace');
      expect(await store.listSets()).toEqual([set('set:a')]);
      expect(await bytesOf((await store.getPhoto('named:x'))?.blob)).toEqual([
        0, 255, 7,
      ]);
      // Without photos, a replacing import leaves none; a merging one keeps what is there.
      await store.importAll(JSON.parse(JSON.stringify(plain)), 'merge');
      expect(await store.getPhoto('named:x')).toBeDefined();
      await store.importAll(JSON.parse(JSON.stringify(plain)), 'replace');
      expect(await store.getPhoto('named:x')).toBeUndefined();
      expect(await store.listDice()).toEqual([die('named:x', 'set:a')]);
      store.close();
    });
  }

  it('skips photo entries that are not photos instead of failing the import', async () => {
    const store = await openStore({ indexedDB: new IDBFactory() });
    const good = {
      id: 'named:x',
      type: 'image/png',
      width: 1,
      height: 1,
      data: 'AQ==',
    };
    await store.importAll(
      {
        app: 'DiceBuddy',
        schemaVersion: 2,
        exportedAt: 1,
        settings: DEFAULT_SETTINGS,
        pools: [],
        sessions: [],
        rolls: [],
        dice: [],
        players: [],
        sets: [],
        photos: [good, { ...good, id: 'named:y', data: '%%%' }, 'photo'],
      },
      'replace',
    );
    expect((await store.getPhoto('named:x'))?.blob.type).toBe('image/png');
    expect(await store.getPhoto('named:y')).toBeUndefined();
  });

  it('upgrades a version 1 database: named dice stay, sets and photos come', async () => {
    const factory = new IDBFactory();
    const v1 = await openStore({
      indexedDB: factory,
      name: 'collection',
      migrations: MIGRATIONS.slice(0, 1),
    });
    const old = {
      id: 'named:red',
      name: 'Red',
      colour: '#f00',
      faces: [1, 2, 3],
      createdAt: 1,
      jailed: true,
    };
    await v1.saveDie(old);
    v1.close();
    const before = await openDatabase(
      factory,
      'collection',
      MIGRATIONS.slice(0, 1),
    );
    expect([...before.objectStoreNames]).not.toContain('sets');
    before.close();

    const v2 = await openStore({ indexedDB: factory, name: 'collection' });
    expect(v2.kind).toBe('indexeddb');
    expect(await v2.listDice()).toEqual([old]);
    expect(await v2.listSets()).toEqual([]);
    expect(await v2.getPhoto('named:red')).toBeUndefined();
    await v2.saveSet(set('set:a'));
    await v2.saveDie({ ...old, setId: 'set:a' });
    expect((await v2.listDice())[0].setId).toBe('set:a');
    v2.close();
  });

  it('switches the dice workshop on for a set, when the settings predate the switches', async () => {
    const store = await openStore({ indexedDB: new IDBFactory() });
    await store.saveSet(set('set:a'));
    expect((await store.readSettings()).features.diceWorkshop).toBe(true);
  });
});

describe('a game master’s data', () => {
  it('keeps steered rolls, their flag and loaded dice through an export and an import', async () => {
    const store = await openStore({ indexedDB: new IDBFactory() });
    const fudged: RollRecord = {
      ...roll('f', 's', 1),
      hidden: true,
      cheat: 'fudge',
      fudgedFrom: [
        { dieId: 'd6', faceIndex: 0, face: 1 },
        { dieId: 'd6', faceIndex: 0, face: 1 },
      ],
    };
    const forced: RollRecord = { ...roll('g', 's', 2), cheat: 'forced' };
    const loaded = {
      id: 'named:x',
      name: 'Lucky',
      colour: '#000',
      faces: [1, 2, 3],
      createdAt: 1,
      jailed: false,
      weights: [1, 1, 4],
    };
    const setup = { pools: { '2×d6': { next: [[5, 5]], min: 4 } } };
    await store.saveSession(session('s'));
    await store.saveRoll(fudged);
    await store.saveRoll(forced);
    await store.saveDie(loaded);
    await store.writeSettings({ ...DEFAULT_SETTINGS, gameMaster: setup });
    const exported: unknown = JSON.parse(
      JSON.stringify(await store.exportAll(1)),
    );
    await store.clearAll();
    await store.importAll(exported, 'replace');
    expect(await store.listAllRolls()).toEqual([fudged, forced]);
    expect(await store.listDice()).toEqual([loaded]);
    expect((await store.readSettings()).gameMaster).toEqual(setup);
  });

  it('reads a named die stored before dice could be loaded as a fair one', async () => {
    const store = await openStore({ indexedDB: new IDBFactory() });
    const old = {
      id: 'named:old',
      name: 'Old',
      colour: '#000',
      faces: [1, 2],
      createdAt: 1,
      jailed: false,
    };
    await store.saveDie(old);
    const [read] = await store.listDice();
    expect(read).toEqual(old);
    expect(read.weights).toBeUndefined();
  });
});

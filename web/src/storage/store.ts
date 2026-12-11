import {
  indexedDbBackend,
  memoryBackend,
  openDatabase,
  type Backend,
} from './backend';
import { MIGRATIONS, upgradeExport, type Migration } from './migrations';
import { pendingWrites, type PendingWrites } from './pending';
import {
  SCHEMA_VERSION,
  STORE_NAMES,
  type ExportData,
  type NamedDieRecord,
  type PlayerRecord,
  type RollRecord,
  type SavedPoolRecord,
  type SessionRecord,
  type Settings,
  type SkinRecord,
} from './schema';
import { featuresInUse, lacksFeatures, withDefaults } from './settings';
import { exportSkin, importSkin } from './skins';

const SETTINGS_KEY = 'settings';

/** The only way the app reads and writes its data. Nothing else touches IndexedDB. */
export interface Store {
  readonly kind: Backend['kind'];
  readSettings(): Promise<Settings>;
  writeSettings(settings: Settings): Promise<void>;

  listPools(): Promise<SavedPoolRecord[]>;
  savePool(pool: SavedPoolRecord): Promise<void>;
  deletePool(id: string): Promise<void>;

  listSessions(): Promise<SessionRecord[]>;
  saveSession(session: SessionRecord): Promise<void>;
  /** Deletes the session with its rolls and players. */
  deleteSession(id: string): Promise<void>;

  listRolls(sessionId: string): Promise<RollRecord[]>;
  listAllRolls(): Promise<RollRecord[]>;
  saveRoll(roll: RollRecord): Promise<void>;
  /** Several rolls in one write: all or none. */
  saveRolls(rolls: readonly RollRecord[]): Promise<void>;
  deleteRoll(id: string): Promise<void>;

  listDice(): Promise<NamedDieRecord[]>;
  saveDie(die: NamedDieRecord): Promise<void>;
  deleteDie(id: string): Promise<void>;

  listPlayers(sessionId: string): Promise<PlayerRecord[]>;
  listAllPlayers(): Promise<PlayerRecord[]>;
  savePlayer(player: PlayerRecord): Promise<void>;
  deletePlayer(id: string): Promise<void>;

  listSkins(): Promise<SkinRecord[]>;
  saveSkin(skin: SkinRecord): Promise<void>;
  deleteSkin(id: string): Promise<void>;

  /** Everything, the skins' images included unless `images` is false. */
  exportAll(now: number, options?: { images?: boolean }): Promise<ExportData>;
  /**
   * Imports an export of any schema version: `replace` empties the store first, `merge` keeps what is there. A skin
   * that fails its checks is left out; what comes back lists the skins taken.
   */
  importAll(raw: unknown, mode: 'replace' | 'merge'): Promise<ExportData>;
  clearAll(): Promise<void>;
  close(): void;
  /** The writes in flight: each write and delete above counts until it is done, an import or a delete as a whole. */
  readonly pending: Pick<PendingWrites, 'count' | 'watch'>;
}

const byTime = <T extends { time: number }>(list: T[]) =>
  list.sort((a, b) => a.time - b.time);
const byCreation = <T extends { createdAt: number }>(list: T[]) =>
  list.sort((a, b) => a.createdAt - b.createdAt);

export function createStore(
  backend: Backend,
  migrations: readonly Migration[] = MIGRATIONS,
): Store {
  const pending = pendingWrites();
  // A write that counts while in flight; the arguments go through unchanged.
  const tracked =
    <A extends unknown[]>(write: (...args: A) => Promise<void>) =>
    (...args: A) =>
      pending.track(write(...args));
  const store: Store = {
    kind: backend.kind,
    pending,
    async readSettings() {
      const stored = await backend.get<{
        key: string;
        value: Partial<Settings>;
      }>('settings', SETTINGS_KEY);
      const value = stored?.value;
      if (!lacksFeatures(value)) return withDefaults(value);
      // Stored before the feature switches existed (or never stored): what is in use stays on, once and for all.
      const settings = withDefaults(
        value,
        featuresInUse({
          pools: await backend.getAll('pools'),
          dice: await backend.getAll('dice'),
          players: await backend.getAll('players'),
          sessions: await backend.getAll('sessions'),
          rolls: await backend.getAll('rolls'),
        }),
      );
      // Best effort: if it cannot be stored now, the same is worked out again next time.
      await store.writeSettings(settings).catch(() => undefined);
      return settings;
    },
    writeSettings: tracked((settings) =>
      backend.put('settings', { key: SETTINGS_KEY, value: settings }),
    ),

    listPools: async () =>
      byCreation(await backend.getAll<SavedPoolRecord>('pools')),
    savePool: tracked((pool) => backend.put('pools', pool)),
    deletePool: tracked((id) => backend.delete('pools', id)),

    listSessions: async () =>
      byCreation(await backend.getAll<SessionRecord>('sessions')),
    saveSession: tracked((session) => backend.put('sessions', session)),
    deleteSession: tracked(async (id) => {
      const rolls = await backend.getAllByIndex<RollRecord>(
        'rolls',
        'sessionId',
        id,
      );
      const players = await backend.getAllByIndex<PlayerRecord>(
        'players',
        'sessionId',
        id,
      );
      await backend.delete('rolls', ...rolls.map((roll) => roll.id));
      await backend.delete('players', ...players.map((player) => player.id));
      await backend.delete('sessions', id);
    }),

    listRolls: async (sessionId) =>
      byTime(
        await backend.getAllByIndex<RollRecord>(
          'rolls',
          'sessionId',
          sessionId,
        ),
      ),
    listAllRolls: async () => byTime(await backend.getAll<RollRecord>('rolls')),
    saveRoll: tracked((roll) => backend.put('rolls', roll)),
    saveRolls: tracked((rolls) => backend.put('rolls', ...rolls)),
    deleteRoll: tracked((id) => backend.delete('rolls', id)),

    listDice: async () =>
      byCreation(await backend.getAll<NamedDieRecord>('dice')),
    saveDie: tracked((die) => backend.put('dice', die)),
    deleteDie: tracked((id) => backend.delete('dice', id)),

    listPlayers: async (sessionId) =>
      (
        await backend.getAllByIndex<PlayerRecord>(
          'players',
          'sessionId',
          sessionId,
        )
      ).sort((a, b) => a.order - b.order),
    listAllPlayers: () => backend.getAll<PlayerRecord>('players'),
    savePlayer: tracked((player) => backend.put('players', player)),
    deletePlayer: tracked((id) => backend.delete('players', id)),

    listSkins: async () =>
      byCreation(await backend.getAll<SkinRecord>('skins')),
    saveSkin: tracked((skin) => backend.put('skins', skin)),
    deleteSkin: tracked((id) => backend.delete('skins', id)),

    async exportAll(now, { images = true } = {}) {
      return {
        app: 'DiceBuddy',
        schemaVersion: SCHEMA_VERSION,
        exportedAt: now,
        settings: await store.readSettings(),
        pools: await backend.getAll('pools'),
        sessions: await backend.getAll('sessions'),
        rolls: await store.listAllRolls(),
        dice: await backend.getAll('dice'),
        players: await backend.getAll('players'),
        skins: await Promise.all(
          (await store.listSkins()).map((skin) => exportSkin(skin, images)),
        ),
      };
    },
    importAll: (raw, mode) =>
      pending.track(
        (async () => {
          const data = upgradeExport(raw, migrations);
          // Merged-in favourites, named dice or players would hide behind a switch that is off, so those switches come on.
          // A replacing import keeps the export's switches; an export from before them gets them worked out the same way.
          const inUse = featuresInUse(data);
          if (mode === 'replace') {
            await backend.clear(...STORE_NAMES);
            await store.writeSettings(
              withDefaults(
                data.settings,
                lacksFeatures(data.settings) ? inUse : {},
              ),
            );
          } else {
            const current = await store.readSettings();
            await store.writeSettings({
              ...current,
              features: { ...current.features, ...inUse },
            });
          }
          await backend.put('pools', ...data.pools);
          await backend.put('sessions', ...data.sessions);
          await backend.put('rolls', ...data.rolls);
          await backend.put('dice', ...data.dice);
          await backend.put('players', ...data.players);
          const taken = data.skins.flatMap((raw) => {
            const skin = importSkin(raw);
            return skin ? [{ raw, skin }] : [];
          });
          await backend.put('skins', ...taken.map(({ skin }) => skin));
          return { ...data, skins: taken.map(({ raw }) => raw) };
        })(),
      ),
    clearAll: tracked(() => backend.clear(...STORE_NAMES)),
    close: () => backend.close(),
  };
  return store;
}

export const DATABASE_NAME = 'dicebuddy';

export interface OpenOptions {
  readonly indexedDB?: IDBFactory;
  readonly name?: string;
  readonly migrations?: readonly Migration[];
}

/** Opens the on-device store; when IndexedDB is missing or refuses, the app keeps working on a memory store for this visit. */
export async function openStore(options: OpenOptions = {}): Promise<Store> {
  const factory = options.indexedDB ?? globalThis.indexedDB;
  const migrations = options.migrations ?? MIGRATIONS;
  // Stryker disable next-line ConditionalExpression: without a factory openDatabase throws, and the catch below falls back to memory all the same.
  if (factory === undefined) return createStore(memoryBackend(), migrations);
  try {
    const database = await openDatabase(
      factory,
      options.name ?? DATABASE_NAME,
      migrations,
    );
    return createStore(indexedDbBackend(database), migrations);
  } catch {
    return createStore(memoryBackend(), migrations);
  }
}

/** Asks the browser not to evict the data under storage pressure; answers whether it agreed. */
export async function requestPersistence(
  storage:
    Pick<StorageManager, 'persist' | 'persisted'> | undefined = globalThis
    .navigator?.storage,
): Promise<boolean> {
  if (!storage?.persist) return false;
  try {
    return (await storage.persisted()) || (await storage.persist());
  } catch {
    return false;
  }
}

/** Whether an error is the browser saying the storage quota is used up. */
export function isQuotaError(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    (error.name === 'QuotaExceededError' || error.code === 22)
  );
}

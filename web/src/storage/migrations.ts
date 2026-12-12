import type { ExportData } from './schema';
import { recordsValid } from './validate';

/**
 * One schema step: `upgrade` changes the IndexedDB stores (runs inside `onupgradeneeded`), `upgradeExport` brings an
 * export written by the previous version up to this one, so an old file still imports.
 */
export interface Migration {
  readonly version: number;
  upgrade(database: IDBDatabase, transaction: IDBTransaction): void;
  upgradeExport(data: Record<string, unknown>): Record<string, unknown>;
}

const version1: Migration = {
  version: 1,
  upgrade(database) {
    database.createObjectStore('settings', { keyPath: 'key' });
    database.createObjectStore('pools', { keyPath: 'id' });
    database.createObjectStore('sessions', { keyPath: 'id' });
    const rolls = database.createObjectStore('rolls', { keyPath: 'id' });
    rolls.createIndex('sessionId', 'sessionId');
    rolls.createIndex('time', 'time');
    database.createObjectStore('dice', { keyPath: 'id' });
    const players = database.createObjectStore('players', { keyPath: 'id' });
    players.createIndex('sessionId', 'sessionId');
  },
  upgradeExport: (data) => data,
};

/** Skins made on the device: a store of their own, and an empty list in an export from before them. */
const version2: Migration = {
  version: 2,
  upgrade(database) {
    database.createObjectStore('skins', { keyPath: 'id' });
  },
  upgradeExport: (data) => ({ ...data, skins: [] }),
};

/**
 * The dice collection: sets that group named dice, and photos of either. Named dice keep their records; the fields
 * they gain (material, origin, set) are optional. An export from before it gets an empty list of sets.
 */
const version3: Migration = {
  version: 3,
  upgrade(database) {
    database.createObjectStore('sets', { keyPath: 'id' });
    database.createObjectStore('photos', { keyPath: 'id' });
  },
  upgradeExport: (data) => ({ ...data, sets: [] }),
};

export const MIGRATIONS: readonly Migration[] = [version1, version2, version3];

export function latestVersion(migrations: readonly Migration[]): number {
  return migrations[migrations.length - 1].version;
}

export class ImportError extends Error {
  constructor(readonly reason: 'notDiceBuddy' | 'tooNew' | 'malformed') {
    super(reason);
  }
}

/** A whole number from 1: what an export's `schemaVersion` must be. */
function isSchemaVersion(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 1;
}

/** Brings an export of any earlier schema version up to the latest one; refuses files from a newer app or another app. */
export function upgradeExport(
  raw: unknown,
  migrations: readonly Migration[] = MIGRATIONS,
): ExportData {
  if (
    typeof raw !== 'object' ||
    raw === null ||
    (raw as { app?: unknown }).app !== 'DiceBuddy'
  ) {
    throw new ImportError('notDiceBuddy');
  }
  let data = raw as Record<string, unknown>;
  const from = data.schemaVersion;
  if (!isSchemaVersion(from)) throw new ImportError('malformed');
  if (from > latestVersion(migrations)) throw new ImportError('tooNew');
  for (const migration of migrations) {
    if (migration.version > from)
      data = {
        ...migration.upgradeExport(data),
        schemaVersion: migration.version,
      };
  }
  for (const list of [
    'pools',
    'sessions',
    'rolls',
    'dice',
    'players',
    'skins',
    'sets',
  ]) {
    if (!Array.isArray(data[list])) throw new ImportError('malformed');
  }
  if (typeof data.settings !== 'object' || data.settings === null)
    throw new ImportError('malformed');
  // A record the app could not read would be stored, and stop the pages that read it: the whole file is refused first.
  if (!recordsValid(data)) throw new ImportError('malformed');
  // Photos are optional in an export; anything but a list of them is left out.
  if (!Array.isArray(data.photos)) {
    data = { ...data };
    delete data.photos;
  }
  return data as unknown as ExportData;
}

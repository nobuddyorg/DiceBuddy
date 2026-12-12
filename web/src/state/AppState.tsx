'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import type { Die } from '@/engine/dice';
import {
  parsePool,
  type NamedDiceLookup,
  type ParseResult,
} from '@/engine/notation';
import { cryptoSource, type RandomSource } from '@/engine/random';
import { useI18n } from '@/i18n/useI18n';
import {
  DEFAULT_SETTINGS,
  type DiceSetRecord,
  type Feature,
  type NamedDieRecord,
  type PhotoRecord,
  type PlayerRecord,
  type RollRecord,
  type SavedPoolRecord,
  type SessionRecord,
  type Settings,
  type SkinRecord,
} from '@/storage/schema';
import {
  isQuotaError,
  openStore,
  requestPersistence,
  type Store,
} from '@/storage/store';

import { rollRecord, type NewRoll } from './rolls';
import { useLeaveGuard } from './useLeaveGuard';
import type { Appearance } from '@/lib/appearance';
import { toWorldSkin } from '@/lib/customSkin';
import { newId } from '@/lib/id';
import { NO_SKIN, setCustomSkins, worldSkin } from '@/lib/worldSkins';
import { toasts } from '@/lib/toasts';

export const PLAYER_COLOURS = [
  '#0072b2',
  '#c75b00',
  '#00805d',
  '#b3487f',
  '#4a7fa3',
  '#7a6a00',
];

export type StorageProblem = 'unavailable' | 'full' | 'failed';

/** For deletions that offer an Undo: `quiet` deletes without (when the deletion is itself an undo). */
export interface DeleteOptions {
  readonly quiet?: boolean;
}

export interface AppState {
  readonly ready: boolean;
  readonly store: Store | undefined;
  readonly storageKind: 'indexeddb' | 'memory' | 'pending';
  readonly persisted: boolean;
  readonly storageProblem: StorageProblem | undefined;
  readonly random: RandomSource;
  readonly settings: Settings;
  updateSettings(change: Partial<Settings>): void;
  /** Switches one of the extras on or off (Settings → Features). */
  setFeature(feature: Feature, on: boolean): void;

  readonly namedDice: readonly NamedDieRecord[];
  readonly namedLookup: NamedDiceLookup;
  saveDie(die: NamedDieRecord): Promise<void>;
  deleteDie(id: string): Promise<void>;
  parse(notation: string): ParseResult;

  /** The dice collection's sets; their dice are the named dice with their `setId`. */
  readonly diceSets: readonly DiceSetRecord[];
  saveSet(set: DiceSetRecord): Promise<void>;
  /** Deletes the set; its dice stay, as single dice. */
  deleteSet(id: string): Promise<void>;
  /** The photo of a die or a set, read when it is shown. */
  readonly photo: (id: string) => Promise<PhotoRecord | undefined>;
  savePhoto(photo: PhotoRecord): Promise<void>;
  deletePhoto(id: string): Promise<void>;

  readonly savedPools: readonly SavedPoolRecord[];
  savePool(name: string, notation: string): Promise<void>;
  deletePool(id: string, options?: DeleteOptions): Promise<void>;

  readonly sessions: readonly SessionRecord[];
  readonly session: SessionRecord | undefined;
  newSession(name?: string): Promise<SessionRecord>;
  selectSession(id: string): void;
  updateSession(session: SessionRecord): Promise<void>;
  deleteSession(id: string, options?: DeleteOptions): Promise<void>;

  readonly rolls: readonly RollRecord[];
  /** Adds a roll to the current session (or to `sessionId`), attributed to the active player unless `playerId` is given. */
  addRoll(
    roll: Omit<NewRoll, 'id' | 'sessionId' | 'time' | 'playerId'> & {
      readonly playerId?: string;
      readonly sessionId?: string;
    },
  ): Promise<RollRecord>;
  deleteRoll(id: string, options?: DeleteOptions): Promise<void>;
  /** Stores a changed roll in place of the one with its id: a game master's fudge of a hidden roll. */
  replaceRoll(roll: RollRecord): Promise<void>;
  readonly lastRoll: RollRecord | undefined;
  /** Hidden rolls uncovered in this visit; the stored roll does not change when it is revealed. */
  readonly revealed: ReadonlySet<string>;
  reveal(id: string): void;

  readonly players: readonly PlayerRecord[];
  readonly activePlayer: PlayerRecord | undefined;
  addPlayer(
    name: string,
    options?: {
      readonly id?: string;
      readonly sessionId?: string;
      readonly colour?: string;
    },
  ): Promise<void>;
  updatePlayer(player: PlayerRecord): Promise<void>;
  removePlayer(id: string): Promise<void>;
  setActivePlayer(id: string | undefined): Promise<void>;

  /** Test bench: each tapped result is a manual roll of the die in a bench session of its own; `id` lets a caller show it at once. */
  addBenchRoll(
    die: Die,
    faceIndex: number,
    options?: { readonly id?: string; readonly time?: number },
  ): Promise<RollRecord>;
  /** Several bench results at once (an imported list), in one write. */
  addBenchRolls(
    die: Die,
    entries: readonly { readonly faceIndex: number; readonly time?: number }[],
  ): Promise<void>;
  /** Starts the bench over for a die: deletes its bench session and the results in it. */
  resetBench(dieId: string): Promise<void>;

  /** Bumped on every write, so screens that query the store directly (long-term statistics) know to re-read. */
  readonly revision: number;
  /** Skins made on the device (Settings → Appearance → Your skins), oldest first, each with its image if it has one. */
  readonly customSkins: readonly SkinRecord[];
  /** Stores a new or changed skin of one's own; while it is the one on, the page takes the change at once. */
  saveSkin(skin: SkinRecord): Promise<void>;
  /** Deletes a skin of one's own; if it was on, the look goes back to no skin. */
  deleteSkin(id: string): Promise<void>;
  /** Re-reads everything, after an import or a delete-all. */
  reload(): Promise<void>;
}

const AppStateContext = createContext<AppState | undefined>(undefined);

export function useAppState(): AppState {
  const context = useContext(AppStateContext);
  if (!context)
    throw new Error('useAppState must be used within an AppStateProvider');
  return context;
}

/** A die record as an engine die: id, faces and the name it is written with in notation. */
export function namedDie(record: NamedDieRecord): Die {
  return { id: record.id, name: record.name, faces: record.faces };
}

export function lookupFor(dice: readonly NamedDieRecord[]): NamedDiceLookup {
  return {
    find(name) {
      const record = dice.find(
        (die) => die.name.toLowerCase() === name.toLowerCase(),
      );
      return record && { die: namedDie(record), jailed: record.jailed };
    },
  };
}

const byCreation = <T extends { readonly createdAt: number }>(list: T[]) =>
  list.sort((a, b) => a.createdAt - b.createdAt);

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const [store, setStore] = useState<Store>();
  const [ready, setReady] = useState(false);
  const [persisted, setPersisted] = useState(false);
  const [storageProblem, setStorageProblem] = useState<StorageProblem>();
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [namedDice, setNamedDice] = useState<NamedDieRecord[]>([]);
  const [diceSets, setDiceSets] = useState<DiceSetRecord[]>([]);
  const [savedPools, setSavedPools] = useState<SavedPoolRecord[]>([]);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [rolls, setRolls] = useState<RollRecord[]>([]);
  const [players, setPlayers] = useState<PlayerRecord[]>([]);
  const [customSkins, setSkinRecords] = useState<readonly SkinRecord[]>([]);
  const [revision, setRevision] = useState(0);
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const random = useMemo(() => cryptoSource(), []);
  const settingsRef = useRef(settings);
  // What a change sees of the sessions and players: changed at once, not only at the next render, so changes made in
  // one go (a roll tapped twice before the page shows the first, a held key) each see the one before.
  const sessionsRef = useRef(sessions);
  const playersRef = useRef(players);
  useLeaveGuard(store);
  useLayoutEffect(() => {
    settingsRef.current = settings;
    sessionsRef.current = sessions;
    playersRef.current = players;
  });

  const guard = useCallback(async <T,>(write: () => Promise<T>): Promise<T> => {
    try {
      const result = await write();
      setRevision((value) => value + 1);
      return result;
    } catch (error) {
      setStorageProblem(isQuotaError(error) ? 'full' : 'failed');
      throw error;
    }
  }, []);

  const loadSession = useCallback(
    async (opened: Store, sessionId: string | undefined) => {
      setRolls(sessionId ? await opened.listRolls(sessionId) : []);
      setPlayers(sessionId ? await opened.listPlayers(sessionId) : []);
    },
    [],
  );

  // The skins made on the device go into the skin registry first, so whatever looks one up by id (the page's look,
  // the dice, the sound) finds it by the time the state that names it renders.
  const showSkins = useCallback((list: readonly SkinRecord[]) => {
    setCustomSkins(list.map(toWorldSkin));
    setSkinRecords(list);
  }, []);

  const loadAll = useCallback(
    async (opened: Store) => {
      const [loadedSettings, dice, sets, pools, loadedSessions, skins] =
        await Promise.all([
          opened.readSettings(),
          opened.listDice(),
          opened.listSets(),
          opened.listPools(),
          opened.listSessions(),
          opened.listSkins(),
        ]);
      showSkins(skins);
      const playSessions = loadedSessions.filter(
        (session) => session.kind === 'play',
      );
      const current =
        playSessions.find(
          (session) => session.id === loadedSettings.currentSessionId,
        ) ?? playSessions.at(-1);
      // A skin of one's own that is gone (deleted, or not in a replacing import) leaves the look as it is without one.
      const appearance: Appearance = worldSkin(loadedSettings.appearance.skin)
        ? loadedSettings.appearance
        : { ...loadedSettings.appearance, skin: NO_SKIN };
      setSettings({
        ...loadedSettings,
        appearance,
        currentSessionId: current?.id,
      });
      setNamedDice(dice);
      setDiceSets(sets);
      setSavedPools(pools);
      setSessions(loadedSessions);
      await loadSession(opened, current?.id);
    },
    [loadSession, showSkins],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // A newer DiceBuddy opened in another tab needs the database to upgrade it: this tab lets go and reloads into
      // that version, rather than block it or keep showing what it can no longer save.
      const opened = await openStore({
        onVersionChange: () => window.location.reload(),
      });
      if (cancelled) {
        opened.close();
        return;
      }
      if (opened.kind === 'memory') setStorageProblem('unavailable');
      try {
        await loadAll(opened);
      } catch {
        setStorageProblem('failed');
      }
      setStore(opened);
      setReady(true);
      setPersisted(await requestPersistence());
    })();
    return () => {
      cancelled = true;
    };
  }, [loadAll]);

  const session = sessions.find(
    (candidate) => candidate.id === settings.currentSessionId,
  );

  const updateSettings = useCallback(
    (change: Partial<Settings>) => {
      const next = { ...settingsRef.current, ...change };
      settingsRef.current = next;
      setSettings(next);
      if (store)
        void guard(() => store.writeSettings(next)).catch(() => undefined);
    },
    [store, guard],
  );

  const setFeature = useCallback(
    (feature: Feature, on: boolean) =>
      updateSettings({
        features: { ...settingsRef.current.features, [feature]: on },
      }),
    [updateSettings],
  );

  // Every write a change needs is placed at once, in the same task as the change, never after an earlier write is
  // done: a write still waiting for its turn when the page goes away would be lost (storage/backend.ts commits the
  // ones already placed). A new session is shown and its save started here; what goes into it is saved alongside.
  const startSession = useCallback(
    (name?: string) => {
      const created: SessionRecord = {
        id: newId(),
        name:
          name?.trim() ||
          t('session.defaultName', { date: new Date().toLocaleDateString() }),
        createdAt: Date.now(),
        kind: 'play',
        passAndPlay: false,
      };
      sessionsRef.current = [...sessionsRef.current, created];
      playersRef.current = [];
      setSessions((list) => [...list, created]);
      setRolls([]);
      setPlayers([]);
      updateSettings({ currentSessionId: created.id });
      const saved = store
        ? guard(() => store.saveSession(created))
        : Promise.resolve();
      return { created, saved };
    },
    [store, guard, t, updateSettings],
  );

  const newSession = useCallback(
    async (name?: string) => {
      const { created, saved } = startSession(name);
      await saved;
      return created;
    },
    [startSession],
  );

  // The current session, or a new one being saved.
  const ensureSession = useCallback(() => {
    const shown = sessionsRef.current.find(
      (candidate) => candidate.id === settingsRef.current.currentSessionId,
    );
    return shown
      ? { created: shown, saved: Promise.resolve() }
      : startSession();
  }, [startSession]);

  const value = useMemo<AppState>(() => {
    const persist = (write: (opened: Store) => Promise<void>) =>
      store ? guard(() => write(store)) : Promise.resolve();
    // With players switched off nobody has a turn: rolls belong to no one and pass-and-play rests.
    const activePlayer = settings.features.players
      ? players.find((player) => player.id === session?.activePlayerId)
      : undefined;
    // The die's bench session, or a new one being saved. Known at once (sessionsRef), so rapid taps share it.
    const benchSession = (
      die: Die,
    ): { bench: SessionRecord; saved: Promise<void> } => {
      const existing = sessionsRef.current.find(
        (s) => s.kind === 'bench' && s.benchDieId === die.id,
      );
      if (existing) return { bench: existing, saved: Promise.resolve() };
      const created: SessionRecord = {
        id: newId(),
        name: t('bench.sessionName', { die: die.name ?? die.id }),
        createdAt: Date.now(),
        kind: 'bench',
        benchDieId: die.id,
        passAndPlay: false,
      };
      sessionsRef.current = [...sessionsRef.current, created];
      setSessions((list) => [...list, created]);
      return {
        bench: created,
        saved: persist((s) => s.saveSession(created)),
      };
    };
    const benchRecord = (
      die: Die,
      bench: SessionRecord,
      faceIndex: number,
      { id, time }: { readonly id?: string; readonly time?: number },
    ) =>
      rollRecord({
        id: id ?? newId(),
        sessionId: bench.id,
        time: time ?? Date.now(),
        pool: { entries: [{ die, count: 1 }] },
        results: [{ die, faceIndex, face: die.faces[faceIndex] }],
        source: 'manual',
        hidden: false,
      });
    return {
      ready,
      store,
      storageKind: store ? store.kind : 'pending',
      persisted,
      storageProblem,
      random,
      settings,
      updateSettings,
      setFeature,
      namedDice,
      namedLookup: lookupFor(namedDice),
      parse: (notation) => parsePool(notation, lookupFor(namedDice)),
      async saveDie(die) {
        setNamedDice((list) =>
          list.some((d) => d.id === die.id)
            ? list.map((d) => (d.id === die.id ? die : d))
            : [...list, die],
        );
        await persist((s) => s.saveDie(die));
      },
      async deleteDie(id) {
        setNamedDice((list) => list.filter((die) => die.id !== id));
        await persist((s) => s.deleteDie(id));
      },
      diceSets,
      async saveSet(set) {
        setDiceSets((list) =>
          list.some((s) => s.id === set.id)
            ? list.map((s) => (s.id === set.id ? set : s))
            : [...list, set],
        );
        await persist((s) => s.saveSet(set));
      },
      async deleteSet(id) {
        setDiceSets((list) => list.filter((set) => set.id !== id));
        setNamedDice((list) =>
          list.map((die) => {
            if (die.setId !== id) return die;
            const single = { ...die };
            delete single.setId;
            return single;
          }),
        );
        await persist((s) => s.deleteSet(id));
      },
      photo: async (id) => store?.getPhoto(id),
      savePhoto: (photo) => persist((s) => s.savePhoto(photo)),
      deletePhoto: (id) => persist((s) => s.deletePhoto(id)),
      savedPools,
      async savePool(name, notation) {
        const pool: SavedPoolRecord = {
          id: newId(),
          name,
          notation,
          createdAt: Date.now(),
        };
        setSavedPools((list) => [...list, pool]);
        await persist((s) => s.savePool(pool));
      },
      async deletePool(id, options = {}) {
        const removed = savedPools.find((pool) => pool.id === id);
        setSavedPools((list) => list.filter((pool) => pool.id !== id));
        await persist((s) => s.deletePool(id));
        if (removed && !options.quiet)
          toasts.show(
            t('undo.favouriteDeleted', { name: removed.name }),
            async () => {
              setSavedPools((list) => byCreation([...list, removed]));
              await persist((s) => s.savePool(removed));
            },
          );
      },
      sessions,
      session,
      newSession,
      selectSession(id) {
        updateSettings({ currentSessionId: id });
        if (store) void loadSession(store, id);
      },
      async updateSession(changed) {
        setSessions((list) =>
          list.map((s) => (s.id === changed.id ? changed : s)),
        );
        await persist((s) => s.saveSession(changed));
      },
      async deleteSession(id, options = {}) {
        const removed = sessions.find((s) => s.id === id);
        // What goes with it, read before it goes, so an Undo can put it all back.
        const [removedRolls, removedPlayers] =
          store && removed && !options.quiet
            ? await Promise.all([store.listRolls(id), store.listPlayers(id)])
            : [[], []];
        const remaining = sessions.filter((s) => s.id !== id);
        const wasCurrent = id === settings.currentSessionId;
        setSessions(remaining);
        await persist((s) => s.deleteSession(id));
        if (wasCurrent) {
          const next = remaining.filter((s) => s.kind === 'play').at(-1);
          updateSettings({ currentSessionId: next?.id });
          if (store) await loadSession(store, next?.id);
        }
        if (removed && !options.quiet)
          toasts.show(
            t('undo.sessionDeleted', { name: removed.name }),
            async () => {
              setSessions((list) => byCreation([...list, removed]));
              await persist(async (s) => {
                await Promise.all([
                  s.saveSession(removed),
                  s.saveRolls(removedRolls),
                  ...removedPlayers.map((player) => s.savePlayer(player)),
                ]);
              });
              if (wasCurrent) {
                updateSettings({ currentSessionId: removed.id });
                if (store) await loadSession(store, removed.id);
              }
            },
          );
      },
      rolls,
      lastRoll: rolls.at(-1),
      revealed,
      reveal: (id) => setRevealed((set) => new Set([...set, id])),
      async addRoll({ sessionId, ...input }) {
        // An explicit session (a shared one, just created) may not be in this render's list yet: it is used by id alone.
        const started = sessionId ? undefined : ensureSession();
        const current = started
          ? started.created
          : sessionsRef.current.find((s) => s.id === sessionId);
        // Whose turn it is in the session shown, as the latest change left it.
        const turnOrder = playersRef.current;
        const active =
          current &&
          settingsRef.current.features.players &&
          current.id === settingsRef.current.currentSessionId
            ? turnOrder.find((player) => player.id === current.activePlayerId)
            : undefined;
        const playerId = input.playerId ?? active?.id;
        const record = rollRecord({
          ...input,
          id: newId(),
          sessionId: sessionId ?? (current as SessionRecord).id,
          time: Date.now(),
          playerId,
        });
        setRolls((list) => [...list, record]);
        const saves = [
          started?.saved ?? Promise.resolve(),
          persist((s) => s.saveRoll(record)),
        ];
        if (current?.passAndPlay && turnOrder.length > 1 && active) {
          const next =
            turnOrder[(turnOrder.indexOf(active) + 1) % turnOrder.length];
          const advanced = { ...current, activePlayerId: next.id };
          sessionsRef.current = sessionsRef.current.map((s) =>
            s.id === advanced.id ? advanced : s,
          );
          setSessions((list) =>
            list.map((s) => (s.id === advanced.id ? advanced : s)),
          );
          saves.push(persist((s) => s.saveSession(advanced)));
        }
        await Promise.all(saves);
        return record;
      },
      async deleteRoll(id, options = {}) {
        const removed = rolls.find((roll) => roll.id === id);
        setRolls((list) => list.filter((roll) => roll.id !== id));
        await persist((s) => s.deleteRoll(id));
        if (removed && !options.quiet)
          toasts.show(t('undo.rollRemoved'), async () => {
            // Back into the log only if its session is still the one shown.
            if (settingsRef.current.currentSessionId === removed.sessionId)
              setRolls((list) =>
                [...list, removed].sort((a, b) => a.time - b.time),
              );
            await persist((s) => s.saveRoll(removed));
          });
      },
      async replaceRoll(changed) {
        setRolls((list) =>
          list.map((roll) => (roll.id === changed.id ? changed : roll)),
        );
        await persist((s) => s.saveRoll(changed));
      },
      players,
      activePlayer,
      async addPlayer(name, options = {}) {
        const started = options.sessionId ? undefined : ensureSession();
        const current = started
          ? started.created
          : sessionsRef.current.find((s) => s.id === options.sessionId);
        const before = playersRef.current;
        const player: PlayerRecord = {
          id: options.id ?? newId(),
          sessionId: options.sessionId ?? (current as SessionRecord).id,
          name: name.trim(),
          colour:
            options.colour ??
            PLAYER_COLOURS[before.length % PLAYER_COLOURS.length],
          order: (before.at(-1)?.order ?? 0) + 1,
        };
        playersRef.current = [...before, player];
        setPlayers((list) => [...list, player]);
        // A new session's save is placed before this update of it: IndexedDB runs the two in that order.
        const saves = [
          started?.saved ?? Promise.resolve(),
          persist((s) => s.savePlayer(player)),
        ];
        // Nobody's turn yet, or the turn of a player since removed: the new player's.
        const turnTaken =
          current?.activePlayerId !== undefined &&
          (current.id !== settingsRef.current.currentSessionId ||
            before.some((p) => p.id === current.activePlayerId));
        if (current && !turnTaken) {
          const updated = { ...current, activePlayerId: player.id };
          sessionsRef.current = sessionsRef.current.map((s) =>
            s.id === updated.id ? updated : s,
          );
          setSessions((list) =>
            list.map((s) => (s.id === updated.id ? updated : s)),
          );
          saves.push(persist((s) => s.saveSession(updated)));
        }
        await Promise.all(saves);
      },
      async updatePlayer(player) {
        setPlayers((list) =>
          list.map((p) => (p.id === player.id ? player : p)),
        );
        await persist((s) => s.savePlayer(player));
      },
      async removePlayer(id) {
        const before = playersRef.current;
        const index = before.findIndex((player) => player.id === id);
        const remaining = before.filter((player) => player.id !== id);
        playersRef.current = remaining;
        setPlayers(remaining);
        const saves = [persist((s) => s.deletePlayer(id))];
        // Whose turn it was leaves: the turn passes on to the next player, as after a roll, or to nobody when none is left.
        const shown = sessionsRef.current.find(
          (s) => s.id === settingsRef.current.currentSessionId,
        );
        if (shown && index >= 0 && shown.activePlayerId === id) {
          const next = remaining.at(index % Math.max(1, remaining.length));
          const updated: SessionRecord = {
            ...shown,
            activePlayerId: next?.id,
          };
          sessionsRef.current = sessionsRef.current.map((s) =>
            s.id === updated.id ? updated : s,
          );
          setSessions((list) =>
            list.map((s) => (s.id === updated.id ? updated : s)),
          );
          saves.push(persist((s) => s.saveSession(updated)));
        }
        await Promise.all(saves);
      },
      async setActivePlayer(id) {
        if (!session) return;
        const updated: SessionRecord = { ...session, activePlayerId: id };
        sessionsRef.current = sessionsRef.current.map((s) =>
          s.id === updated.id ? updated : s,
        );
        setSessions((list) =>
          list.map((s) => (s.id === updated.id ? updated : s)),
        );
        await persist((s) => s.saveSession(updated));
      },
      async addBenchRoll(die, faceIndex, options = {}) {
        const { bench, saved } = benchSession(die);
        const record = benchRecord(die, bench, faceIndex, options);
        await Promise.all([saved, persist((s) => s.saveRoll(record))]);
        return record;
      },
      async addBenchRolls(die, entries) {
        if (entries.length === 0) return;
        const { bench, saved } = benchSession(die);
        const now = Date.now();
        // Without times of their own, imported results keep their order a millisecond apart.
        const records = entries.map((entry, index) =>
          benchRecord(die, bench, entry.faceIndex, {
            time: entry.time ?? now - entries.length + index,
          }),
        );
        await Promise.all([saved, persist((s) => s.saveRolls(records))]);
      },
      async resetBench(dieId) {
        const bench = sessions.find(
          (s) => s.kind === 'bench' && s.benchDieId === dieId,
        );
        if (!bench) return;
        sessionsRef.current = sessionsRef.current.filter(
          (s) => s.id !== bench.id,
        );
        setSessions((list) => list.filter((s) => s.id !== bench.id));
        await persist((s) => s.deleteSession(bench.id));
      },
      customSkins,
      async saveSkin(skin) {
        showSkins(
          [...customSkins.filter((other) => other.id !== skin.id), skin].sort(
            (a, b) => a.createdAt - b.createdAt,
          ),
        );
        await persist((s) => s.saveSkin(skin));
      },
      async deleteSkin(id) {
        if (settings.appearance.skin === id)
          updateSettings({
            appearance: { ...settings.appearance, skin: NO_SKIN },
          });
        showSkins(customSkins.filter((skin) => skin.id !== id));
        await persist((s) => s.deleteSkin(id));
      },
      revision,
      async reload() {
        if (store) await loadAll(store);
        setRevision((value) => value + 1);
      },
    };
  }, [
    ready,
    store,
    persisted,
    storageProblem,
    random,
    settings,
    updateSettings,
    setFeature,
    namedDice,
    diceSets,
    savedPools,
    sessions,
    session,
    newSession,
    ensureSession,
    loadSession,
    loadAll,
    rolls,
    revealed,
    players,
    customSkins,
    showSkins,
    revision,
    guard,
    t,
  ]);

  return (
    <AppStateContext.Provider value={value}>
      {children}
    </AppStateContext.Provider>
  );
}

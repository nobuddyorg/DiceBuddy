'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import {
  commitment,
  fairRoll,
  newSeed,
  verify,
  type Verification,
} from '@/engine/fair';
import { formatPool } from '@/engine/notation';
import { useAppState } from '@/state/AppState';
import { colourFor, PLAYER_COLOURS } from '@/state/players';

import { acceptAnswer, answerOffer, createOffer, type Pending } from './peer';
import {
  parseGuestMessage,
  parseHostMessage,
  resolveRoll,
  sharedRollOf,
  type HostMessage,
  type Participant,
  type SharedRoll,
} from './protocol';
import { newId } from '@/lib/id';

export type LinkStatus = 'connecting' | 'connected' | 'disconnected' | 'failed';

interface Guest {
  readonly participant: Participant;
  readonly seed: string;
  channel?: RTCDataChannel;
  connection?: RTCPeerConnection;
  status: LinkStatus;
}

interface HostState {
  readonly role: 'host';
  readonly sessionName: string;
  readonly seed: string;
  readonly commitment: string;
  readonly me: Participant;
  readonly guests: Map<string, Guest>;
  pending?: Pending;
  readonly log: SharedRoll[];
  revealed: boolean;
}

interface GuestState {
  readonly role: 'guest';
  readonly me: Participant;
  readonly seed: string;
  connection?: RTCPeerConnection;
  channel?: RTCDataChannel;
  answerCode?: string;
  status: LinkStatus;
  sessionName?: string;
  commitment?: string;
  participants: readonly Participant[];
  log: SharedRoll[];
  verification?: Verification;
}

export type SharedState = HostState | GuestState | { readonly role: 'idle' };

/** A render copy of the live state, so a render never reads a ref and never sees later mutations. */
function snapshot(state: SharedState): SharedState {
  if (state.role === 'host')
    return {
      ...state,
      log: [...state.log],
      guests: new Map(
        [...state.guests].map(([id, guest]) => [id, { ...guest }]),
      ),
    };
  if (state.role === 'guest') return { ...state, log: [...state.log] };
  return state;
}

/** Sends now on an open channel, or as soon as one still connecting opens; a closed channel drops it. */
function sendWhenOpen(channel: RTCDataChannel, text: string): void {
  if (channel.readyState === 'open') channel.send(text);
  else if (channel.readyState === 'connecting')
    channel.addEventListener('open', () => channel.send(text), { once: true });
}

// A guest repeats its hello until the host's welcome arrives: the first one can beat the host's side of the channel open.
const HELLO_INTERVAL_MS = 1000;
const HELLO_ATTEMPTS = 15;

/** A shared session: the host rolls for everyone (commit-reveal fair), guests send requests and verify at the end. */
export function useSharedSession() {
  const app = useAppState();
  const appRef = useRef(app);
  useLayoutEffect(() => {
    appRef.current = app;
  });
  const stateRef = useRef<SharedState>({ role: 'idle' });
  // The connection callbacks mutate stateRef; each refresh renders a copy of it.
  const [state, setState] = useState<SharedState>({ role: 'idle' });
  const refresh = useCallback(() => setState(snapshot(stateRef.current)), []);
  const sessionIdRef = useRef<string | undefined>(undefined);

  const saveLocally = useCallback(async (roll: SharedRoll) => {
    const resolved = resolveRoll(roll);
    if (!resolved) return;
    const dice = resolved.pool.entries.flatMap((entry) =>
      Array.from({ length: entry.count }, () => entry.die),
    );
    await appRef.current.addRoll({
      pool: resolved.pool,
      results: resolved.faces.map((f) => ({
        die: dice[f.dieIndex],
        faceIndex: f.faceIndex,
        face: f.face,
      })),
      source: 'shared',
      hidden: false,
      playerId: roll.playerId,
      rollNumber: roll.rollNumber,
      sessionId: sessionIdRef.current,
    });
  }, []);

  // Who is already a player of the local session: the app's own list lags a render behind the messages.
  const localPlayersRef = useRef(new Set<string>());
  const addLocalPlayer = useCallback(async (participant: Participant) => {
    if (localPlayersRef.current.has(participant.id)) return;
    localPlayersRef.current.add(participant.id);
    await appRef.current.addPlayer(participant.name, {
      id: participant.id,
      sessionId: sessionIdRef.current,
      colour: participant.colour,
    });
  }, []);

  // ---- Host ----
  const broadcast = useCallback((message: HostMessage) => {
    const state = stateRef.current;
    if (state.role !== 'host') return;
    const text = JSON.stringify(message);
    for (const guest of state.guests.values())
      if (guest.channel) sendWhenOpen(guest.channel, text);
  }, []);

  const participants = useCallback(
    (state: HostState): Participant[] => [
      state.me,
      ...[...state.guests.values()].map((g) => g.participant),
    ],
    [],
  );

  const hostRoll = useCallback(
    async (notation: string, playerId: string) => {
      const state = stateRef.current;
      if (state.role !== 'host' || state.revealed) return;
      const parsed = appRef.current.parse(notation);
      if (!parsed.ok || parsed.pool.entries.length === 0) return;
      // Named dice are this device's own; a shared roll travels as standard and custom dice only.
      if (parsed.pool.entries.some((entry) => entry.die.name !== undefined))
        return;
      const rollNumber = state.log.length + 1;
      const guestSeeds = [...state.guests.values()].map((g) => g.seed);
      const results = fairRoll(parsed.pool, state.seed, guestSeeds, rollNumber);
      const roll: SharedRoll = {
        rollNumber,
        playerId,
        notation: formatPool(parsed.pool),
        faceIndices: results.map((r) => r.faceIndex),
        guestSeeds,
        time: Date.now(),
      };
      state.log.push(roll);
      broadcast({ type: 'roll', roll: sharedRollOf(roll) });
      refresh();
      await saveLocally(roll);
    },
    [broadcast, refresh, saveLocally],
  );

  const attachGuestChannel = useCallback(
    (channel: RTCDataChannel, connection: RTCPeerConnection) => {
      let guestId: string | undefined;
      channel.onmessage = (event) => {
        const state = stateRef.current;
        if (state.role !== 'host' || typeof event.data !== 'string') return;
        const message = parseGuestMessage(event.data);
        if (!message) return;
        if (message.type === 'hello') {
          guestId = message.id;
          const existing = state.guests.get(message.id);
          const participant = existing?.participant ?? {
            id: message.id,
            name: message.name,
            colour: colourFor(state.guests.size + 1),
          };
          // A rejoining guest keeps their seed from the first join, so earlier rolls still verify.
          state.guests.set(message.id, {
            participant,
            seed: existing?.seed ?? message.seed,
            channel,
            connection,
            status: 'connected',
          });
          void addLocalPlayer(participant);
          // A repeated hello (the guest did not hear back yet) gets the same welcome again; the guest ignores what it has.
          sendWhenOpen(
            channel,
            JSON.stringify({
              type: 'welcome',
              sessionName: state.sessionName,
              commitment: state.commitment,
              you: message.id,
              participants: participants(state),
              rolls: state.log.map(sharedRollOf),
            } satisfies HostMessage),
          );
          broadcast({
            type: 'participants',
            participants: participants(state),
          });
          if (state.revealed)
            sendWhenOpen(
              channel,
              JSON.stringify({
                type: 'reveal',
                seed: state.seed,
              } satisfies HostMessage),
            );
          refresh();
        } else if (guestId) {
          void hostRoll(message.notation, guestId);
        }
      };
      const lost = () => {
        const state = stateRef.current;
        if (state.role !== 'host' || !guestId) return;
        const guest = state.guests.get(guestId);
        if (guest && guest.channel === channel) guest.status = 'disconnected';
        refresh();
      };
      channel.onclose = lost;
      connection.addEventListener('connectionstatechange', () => {
        if (
          connection.connectionState === 'failed' ||
          connection.connectionState === 'disconnected'
        )
          lost();
      });
    },
    [addLocalPlayer, broadcast, hostRoll, participants, refresh],
  );

  const startHost = useCallback(
    async (name: string, sessionName: string) => {
      const seed = newSeed();
      const me = { id: `host-${newId()}`, name, colour: PLAYER_COLOURS[0] };
      const created = await appRef.current.newSession(sessionName);
      sessionIdRef.current = created.id;
      localPlayersRef.current = new Set();
      stateRef.current = {
        role: 'host',
        sessionName,
        seed,
        commitment: commitment(seed),
        me,
        guests: new Map(),
        log: [],
        revealed: false,
      };
      await addLocalPlayer(me);
      refresh();
    },
    [addLocalPlayer, refresh],
  );

  const inviteGuest = useCallback(async () => {
    const state = stateRef.current;
    if (state.role !== 'host') return;
    state.pending?.connection.close();
    const pending = await createOffer(appRef.current.settings.stun);
    state.pending = pending;
    pending.channel.onopen = () => refresh();
    attachGuestChannel(pending.channel, pending.connection);
    refresh();
  }, [attachGuestChannel, refresh]);

  const completeInvite = useCallback(
    async (answerCode: string) => {
      const state = stateRef.current;
      if (state.role !== 'host' || !state.pending) return;
      await acceptAnswer(state.pending.connection, answerCode);
      const connection = state.pending.connection;
      state.pending = undefined;
      connection.addEventListener('connectionstatechange', refresh);
      refresh();
    },
    [refresh],
  );

  const reveal = useCallback(() => {
    const state = stateRef.current;
    if (state.role !== 'host') return;
    state.revealed = true;
    broadcast({ type: 'reveal', seed: state.seed });
    refresh();
  }, [broadcast, refresh]);

  // ---- Guest ----
  const handleHostMessage = useCallback(
    async (raw: unknown) => {
      const state = stateRef.current;
      if (state.role !== 'guest' || typeof raw !== 'string') return;
      const message = parseHostMessage(raw);
      if (!message) return;
      if (message.type === 'welcome') {
        if (state.commitment && state.commitment !== message.commitment) return;
        const firstJoin = !state.sessionName;
        state.sessionName = message.sessionName;
        state.commitment = message.commitment;
        state.participants = message.participants;
        if (firstJoin) {
          const created = await appRef.current.newSession(message.sessionName);
          sessionIdRef.current = created.id;
          localPlayersRef.current = new Set();
        }
        for (const participant of message.participants)
          await addLocalPlayer(participant);
        const known = new Set(state.log.map((r) => r.rollNumber));
        for (const roll of message.rolls) {
          if (known.has(roll.rollNumber)) continue;
          state.log.push(roll);
          await saveLocally(roll);
        }
      } else if (message.type === 'participants') {
        state.participants = message.participants;
        for (const participant of message.participants)
          await addLocalPlayer(participant);
      } else if (message.type === 'roll') {
        if (state.log.some((r) => r.rollNumber === message.roll.rollNumber))
          return;
        state.log.push(message.roll);
        await saveLocally(message.roll);
      } else if (state.commitment) {
        state.verification = verify(
          state.commitment,
          message.seed,
          state.log.map((roll) => ({
            ...roll,
            pool: resolveRoll(roll)?.pool ?? { entries: [] },
          })),
        );
      }
      refresh();
    },
    [addLocalPlayer, refresh, saveLocally],
  );

  const joinWithOffer = useCallback(
    async (name: string, offerCode: string) => {
      const previous = stateRef.current;
      const me =
        previous.role === 'guest'
          ? previous.me
          : { id: newId(), name, colour: PLAYER_COLOURS[1] };
      const seed = previous.role === 'guest' ? previous.seed : newSeed();
      const answered = await answerOffer(
        offerCode,
        appRef.current.settings.stun,
      );
      const state: GuestState =
        previous.role === 'guest'
          ? Object.assign(previous, {
              connection: answered.connection,
              answerCode: answered.code,
              status: 'connecting',
              channel: undefined,
            })
          : {
              role: 'guest',
              me,
              seed,
              connection: answered.connection,
              answerCode: answered.code,
              status: 'connecting',
              participants: [],
              log: [],
            };
      stateRef.current = state;
      refresh();
      const channel = await answered.channel;
      state.channel = channel;
      const hello = JSON.stringify({
        type: 'hello',
        name: me.name,
        seed,
        id: me.id,
      });
      // The host sends on a channel only once it has registered the guest, so any message means the hello landed.
      let heard = false;
      const open = () => {
        state.status = 'connected';
        state.answerCode = undefined;
        channel.send(hello);
        let attempts = 1;
        const repeat = setInterval(() => {
          if (
            heard ||
            channel.readyState !== 'open' ||
            attempts >= HELLO_ATTEMPTS
          )
            clearInterval(repeat);
          else {
            attempts++;
            channel.send(hello);
          }
        }, HELLO_INTERVAL_MS);
        refresh();
      };
      if (channel.readyState === 'open') open();
      else channel.onopen = open;
      // One message at a time: a welcome creates the local session, and the participants list right behind it must find it.
      let queue = Promise.resolve();
      channel.onmessage = (event) => {
        heard = true;
        queue = queue
          .then(() => handleHostMessage(event.data))
          .catch((error: unknown) =>
            console.error('Shared session message failed:', error),
          );
      };
      channel.onclose = () => {
        state.status = 'disconnected';
        refresh();
      };
      answered.connection.addEventListener('connectionstatechange', () => {
        if (answered.connection.connectionState === 'failed') {
          state.status =
            state.status === 'connected' ? 'disconnected' : 'failed';
          refresh();
        }
      });
    },
    [handleHostMessage, refresh],
  );

  const requestRoll = useCallback((notation: string) => {
    const state = stateRef.current;
    if (state.role === 'guest' && state.channel?.readyState === 'open')
      state.channel.send(JSON.stringify({ type: 'rollRequest', notation }));
  }, []);

  const leave = useCallback(() => {
    const state = stateRef.current;
    if (state.role === 'host') {
      state.pending?.connection.close();
      for (const guest of state.guests.values()) guest.connection?.close();
    }
    if (state.role === 'guest') state.connection?.close();
    stateRef.current = { role: 'idle' };
    refresh();
  }, [refresh]);

  useEffect(() => () => leave(), [leave]);

  return {
    state,
    startHost,
    inviteGuest,
    completeInvite,
    hostRoll,
    reveal,
    joinWithOffer,
    requestRoll,
    leave,
    participants,
  };
}

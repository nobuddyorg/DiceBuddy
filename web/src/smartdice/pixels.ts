/**
 * The Bluetooth messages of Pixels dice (GameWithPixels / Systemic Games), as their published protocol describes them:
 * https://github.com/GameWithPixels/.github/blob/main/doc/CommunicationsProtocol.md
 * and as their open-source (MIT) libraries define them – @systemic-games/pixels-core-connect: DieMessages.ts,
 * PixelsBluetoothIds.ts, PixelRollState.ts, PixelBatteryState.ts; @systemic-games/pixels-core-animation:
 * PixelDieType.ts, DiceUtils.ts (https://github.com/GameWithPixels/pixels-js). Only the few messages a roll needs are
 * read here: who the die is, its roll state and its battery. Every message is one id byte and then its data, with
 * multi-byte values little-endian.
 */

/** The service and characteristics of current firmware (PixelsBluetoothIds.die). */
export const PIXELS_UUIDS = {
  service: 'a6b90001-7a5a-43f2-a962-350c8edc9b5b',
  notify: 'a6b90002-7a5a-43f2-a962-350c8edc9b5b',
  write: 'a6b90003-7a5a-43f2-a962-350c8edc9b5b',
} as const;

/** The ones of older firmware (PixelsBluetoothIds.legacyDie; the protocol document's table). */
export const PIXELS_LEGACY_UUIDS = {
  service: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  notify: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  write: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
} as const;

/** Message ids (MessageTypeValues): the first byte of every message. */
export const MESSAGE = {
  whoAreYou: 1,
  iAmADie: 2,
  rollState: 3,
  requestBatteryLevel: 33,
  batteryLevel: 34,
} as const;

/** PixelRollStateValues, in order from 0. */
export const ROLL_STATES = [
  'unknown',
  'rolled',
  'handling',
  'rolling',
  'crooked',
  'onFace',
] as const;
export type RollState = (typeof ROLL_STATES)[number];

/** PixelDieTypeValues, in order from 0. */
export const DIE_TYPES = [
  'unknown',
  'd4',
  'd6',
  'd8',
  'd10',
  'd00',
  'd12',
  'd20',
  'd6pipped',
  'd6fudge',
] as const;
export type DieType = (typeof DIE_TYPES)[number];

/** PixelBatteryStateValues 2 and 3: charging, and charged but still on the charger (isPixelChargingOrDone). */
const CHARGING_STATES = [2, 3];

/** The size of the identity message of legacy firmware (LegacyIAmADie.expectedSize); newer firmware sends chunks. */
export const LEGACY_IDENTITY_SIZE = 22;

export interface Identity {
  readonly type: 'iAmADie';
  readonly dieType: DieType;
  readonly ledCount: number;
  readonly rollState: RollState;
  readonly faceIndex: number;
  readonly batteryLevel: number;
  readonly charging: boolean;
  /** The name the owner gave the die; legacy firmware does not send it. */
  readonly name?: string;
}

export type PixelsMessage =
  | Identity
  | {
      readonly type: 'rollState';
      readonly state: RollState;
      readonly faceIndex: number;
    }
  | {
      readonly type: 'batteryLevel';
      readonly level: number;
      readonly charging: boolean;
    };

/** "Who are you?": asks the die for its identity (an IAmADie in reply). */
export function encodeWhoAreYou(): Uint8Array<ArrayBuffer> {
  return Uint8Array.of(MESSAGE.whoAreYou);
}

/** Asks for the battery level; the die also sends it by itself whenever it changes. */
export function encodeRequestBatteryLevel(): Uint8Array<ArrayBuffer> {
  return Uint8Array.of(MESSAGE.requestBatteryLevel);
}

/** A notification from the die, read; undefined for messages a roll does not need and for malformed ones. */
export function parseMessage(bytes: Uint8Array): PixelsMessage | undefined {
  const id = bytes[0];
  if (id === MESSAGE.iAmADie)
    return bytes.length === LEGACY_IDENTITY_SIZE
      ? legacyIdentity(bytes)
      : chunkedIdentity(bytes);
  // RollState and BatteryLevel are both three bytes: the id and two of data.
  if (bytes.length < 3) return undefined;
  if (id === MESSAGE.rollState)
    return {
      type: 'rollState',
      state: rollState(bytes[1]),
      faceIndex: bytes[2],
    };
  if (id === MESSAGE.batteryLevel)
    return {
      type: 'batteryLevel',
      level: bytes[1],
      charging: CHARGING_STATES.includes(bytes[2]),
    };
  return undefined;
}

function rollState(value: number): RollState {
  return ROLL_STATES[value] ?? 'unknown';
}

/** A die type the message does not tell is guessed from the LED count, as the library does (estimateDieType). */
function dieType(value: number, ledCount: number): DieType {
  const sent = DIE_TYPES[value] ?? 'unknown';
  if (sent !== 'unknown') return sent;
  const byLeds: Partial<Record<number, DieType>> = {
    4: 'd4',
    6: 'd6',
    8: 'd8',
    10: 'd10',
    12: 'd12',
    20: 'd20',
    21: 'd6pipped',
  };
  return byLeds[ledCount] ?? 'unknown';
}

/**
 * LegacyIAmADie, 22 bytes: id, LED count, colourway, die type, data set hash (4), Pixel id (4), available flash (2),
 * build timestamp (4), roll state, face index, battery level, battery state.
 */
function legacyIdentity(bytes: Uint8Array): Identity {
  return {
    type: 'iAmADie',
    dieType: dieType(bytes[3], bytes[1]),
    ledCount: bytes[1],
    rollState: rollState(bytes[18]),
    faceIndex: bytes[19],
    batteryLevel: bytes[20],
    charging: CHARGING_STATES.includes(bytes[21]),
  };
}

/** The chunks of IAmADie, in order; each starts with its own size in bytes, the size byte included. */
const CHUNKS = [
  'version',
  'dieInfo',
  'designName',
  'dieName',
  'settings',
  'status',
] as const;

/**
 * IAmADie of current firmware: after the id, chunks that each start with their size, so a newer firmware may make one
 * longer. Read: die info (size, Pixel id (4), chip model, die type, LED count, colourway), the die's name
 * (zero-terminated text) and status (size, battery level, battery state, roll state, face index).
 */
function chunkedIdentity(bytes: Uint8Array): Identity | undefined {
  const chunks = new Map<(typeof CHUNKS)[number], Uint8Array>();
  let offset = 1;
  for (const name of CHUNKS) {
    // A missing or zero size leaves the chunks empty, and the checks below refuse the message.
    const size = bytes[offset];
    // A chunk running past the end of the message: not one this can read (the library would fail on it too).
    if (offset + size > bytes.length) return undefined;
    chunks.set(name, bytes.subarray(offset, offset + size));
    offset += size;
  }
  const info = chunks.get('dieInfo') as Uint8Array;
  const status = chunks.get('status') as Uint8Array;
  if (info.length < 9 || status.length < 5) return undefined;
  const nameBytes = (chunks.get('dieName') as Uint8Array).subarray(1);
  const end = nameBytes.indexOf(0);
  const name = new TextDecoder().decode(
    end < 0 ? nameBytes : nameBytes.subarray(0, end),
  );
  return {
    type: 'iAmADie',
    dieType: dieType(info[6], info[7]),
    ledCount: info[7],
    rollState: rollState(status[3]),
    faceIndex: status[4],
    batteryLevel: status[1],
    charging: CHARGING_STATES.includes(status[2]),
    ...(name === '' ? {} : { name }),
  };
}

const fromOne = (index: number) => index + 1;

/** Per die type: how many faces, and the value of each face index (DiceUtils.getFaceCount and faceFromIndex). */
const FACES: Partial<
  Record<DieType, readonly [number, (index: number) => number]>
> = {
  d4: [4, fromOne],
  d6: [6, fromOne],
  d6pipped: [6, fromOne],
  d8: [8, fromOne],
  d10: [10, (index) => index],
  d00: [10, (index) => index * 10],
  d12: [12, fromOne],
  d20: [20, fromOne],
};

/**
 * The values a die type shows, in face-index order: a d10 shows 0–9, a percentile d00 00–90, the others 1–N. Fudge
 * dice and dice of unknown type have none this app can count.
 */
export function faceValues(type: DieType): readonly number[] | undefined {
  const faces = FACES[type];
  return (
    faces && Array.from({ length: faces[0] }, (_, index) => faces[1](index))
  );
}

/** The value a roll shows: undefined for a face index the die type does not have. */
export function faceValue(
  type: DieType,
  faceIndex: number,
): number | undefined {
  return faceValues(type)?.[faceIndex];
}

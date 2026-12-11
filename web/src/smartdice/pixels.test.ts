import { describe, expect, it } from 'vitest';

import {
  DIE_TYPES,
  encodeRequestBatteryLevel,
  encodeWhoAreYou,
  faceValue,
  faceValues,
  LEGACY_IDENTITY_SIZE,
  MESSAGE,
  parseMessage,
  PIXELS_LEGACY_UUIDS,
  PIXELS_UUIDS,
  ROLL_STATES,
} from './pixels';

const bytes = (...values: number[]) => Uint8Array.from(values);

/**
 * LegacyIAmADie as the protocol document's table lays it out (22 bytes, little-endian): id 2, LED count, design &
 * colour, die type, data set hash (4), Pixel id (4), available flash (2), build timestamp (4), roll state, current face,
 * battery level, battery state.
 */
function legacyIdentity({
  ledCount = 20,
  dieType = 7,
  rollState = 5,
  face = 19,
  battery = 87,
  batteryState = 0,
} = {}) {
  return bytes(
    2,
    ledCount,
    3,
    dieType,
    ...[0x78, 0x56, 0x34, 0x12],
    ...[0xef, 0xbe, 0xad, 0xde],
    ...[0x00, 0x40],
    ...[0x00, 0x2f, 0x65, 0x65],
    rollState,
    face,
    battery,
    batteryState,
  );
}

const text = (value: string) => [...new TextEncoder().encode(value)];

/**
 * IAmADie of current firmware, chunk by chunk as pixels-core-connect's DieMessages.ts declares them; each chunk starts
 * with its size, that byte included.
 */
function identity({
  dieType = 2,
  ledCount = 6,
  name = 'Red six',
  battery = 64,
  batteryState = 2,
  rollState = 1,
  face = 4,
  statusExtra = [] as number[],
} = {}) {
  const version = [15, 0x01, 0x02, ...[0, 0, 0, 0], 0, 1, 0, 1, 0, 1, 0, 1];
  const info = [9, ...[0xef, 0xbe, 0xad, 0xde], 1, dieType, ledCount, 2];
  const design = [1];
  const nameBytes = [...text(name), 0];
  const dieName = [1 + nameBytes.length, ...nameBytes];
  const settings = [13, ...new Array<number>(12).fill(0)];
  const status = [
    5 + statusExtra.length,
    battery,
    batteryState,
    rollState,
    face,
    ...statusExtra,
  ];
  return bytes(
    2,
    ...version,
    ...info,
    ...design,
    ...dieName,
    ...settings,
    ...status,
  );
}

describe('Pixels: what the app sends', () => {
  it('asks who the die is with the single byte 0x01', () => {
    expect(encodeWhoAreYou()).toEqual(bytes(0x01));
  });

  it('asks for the battery with message 33', () => {
    expect(encodeRequestBatteryLevel()).toEqual(bytes(33));
  });

  it('uses the services and characteristics the vendor publishes', () => {
    expect(PIXELS_LEGACY_UUIDS).toEqual({
      service: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
      notify: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
      write: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
    });
    expect(PIXELS_UUIDS).toEqual({
      service: 'a6b90001-7a5a-43f2-a962-350c8edc9b5b',
      notify: 'a6b90002-7a5a-43f2-a962-350c8edc9b5b',
      write: 'a6b90003-7a5a-43f2-a962-350c8edc9b5b',
    });
    expect(MESSAGE).toEqual({
      whoAreYou: 1,
      iAmADie: 2,
      rollState: 3,
      requestBatteryLevel: 33,
      batteryLevel: 34,
    });
  });
});

describe('Pixels: RollState', () => {
  it('reads the state and the face index', () => {
    expect(parseMessage(bytes(3, 1, 19))).toEqual({
      type: 'rollState',
      state: 'rolled',
      faceIndex: 19,
    });
    expect(parseMessage(bytes(3, 3, 0))).toEqual({
      type: 'rollState',
      state: 'rolling',
      faceIndex: 0,
    });
  });

  it('knows every state in order, and reads one it does not know as unknown', () => {
    ROLL_STATES.forEach((state, value) =>
      expect(parseMessage(bytes(3, value, 2))).toMatchObject({ state }),
    );
    expect(ROLL_STATES).toEqual([
      'unknown',
      'rolled',
      'handling',
      'rolling',
      'crooked',
      'onFace',
    ]);
    expect(parseMessage(bytes(3, 6, 2))).toMatchObject({ state: 'unknown' });
  });

  it('refuses one cut short', () => {
    expect(parseMessage(bytes(3, 1))).toBeUndefined();
  });
});

describe('Pixels: BatteryLevel', () => {
  it('reads the level and whether it is charging (states 2 and 3)', () => {
    expect(parseMessage(bytes(34, 87, 0))).toEqual({
      type: 'batteryLevel',
      level: 87,
      charging: false,
    });
    const charging = [0, 1, 2, 3, 4, 5].map(
      (state) =>
        (parseMessage(bytes(34, 50, state)) as { charging: boolean }).charging,
    );
    expect(charging).toEqual([false, false, true, true, false, false]);
  });

  it('refuses one cut short', () => {
    expect(parseMessage(bytes(34, 87))).toBeUndefined();
  });
});

describe('Pixels: other messages', () => {
  it('passes over messages a roll does not need, and nothing at all', () => {
    expect(parseMessage(bytes(4, 0, 0, 0))).toBeUndefined();
    expect(parseMessage(bytes(1))).toBeUndefined();
    expect(parseMessage(bytes())).toBeUndefined();
  });
});

describe('Pixels: IAmADie of legacy firmware', () => {
  it('is the one of exactly 22 bytes', () => {
    expect(legacyIdentity()).toHaveLength(LEGACY_IDENTITY_SIZE);
    expect(LEGACY_IDENTITY_SIZE).toBe(22);
  });

  it('reads the type, LED count, roll, face and battery', () => {
    expect(parseMessage(legacyIdentity())).toEqual({
      type: 'iAmADie',
      dieType: 'd20',
      ledCount: 20,
      rollState: 'onFace',
      faceIndex: 19,
      batteryLevel: 87,
      charging: false,
    });
    expect(
      parseMessage(legacyIdentity({ batteryState: 2, rollState: 9 })),
    ).toMatchObject({ charging: true, rollState: 'unknown' });
  });

  it('guesses the type from the LED count when the die does not say', () => {
    const guessed = [4, 6, 8, 10, 12, 20, 21, 7].map(
      (ledCount) =>
        (
          parseMessage(legacyIdentity({ dieType: 0, ledCount })) as {
            dieType: string;
          }
        ).dieType,
    );
    expect(guessed).toEqual([
      'd4',
      'd6',
      'd8',
      'd10',
      'd12',
      'd20',
      'd6pipped',
      'unknown',
    ]);
    // A type it does not know is guessed the same way.
    expect(
      parseMessage(legacyIdentity({ dieType: 42, ledCount: 8 })),
    ).toMatchObject({ dieType: 'd8' });
  });
});

describe('Pixels: IAmADie of current firmware', () => {
  it('reads the die info, name and status chunks', () => {
    expect(parseMessage(identity())).toEqual({
      type: 'iAmADie',
      dieType: 'd6',
      ledCount: 6,
      rollState: 'rolled',
      faceIndex: 4,
      batteryLevel: 64,
      charging: true,
      name: 'Red six',
    });
  });

  it('reads every die type in order', () => {
    DIE_TYPES.forEach((dieType, value) =>
      expect(
        parseMessage(identity({ dieType: value, ledCount: 0 })),
      ).toMatchObject({ dieType }),
    );
  });

  it('leaves out an empty name and reads one sent without its end', () => {
    expect(parseMessage(identity({ name: '' }))).not.toHaveProperty('name');
    const unterminated = identity({ name: 'Ab' });
    // The name chunk without its closing zero: one byte shorter, the size byte too.
    const nameStart = 1 + 15 + 9 + 1;
    const cut = Uint8Array.from([
      ...unterminated.subarray(0, nameStart),
      3,
      ...text('Ab'),
      ...unterminated.subarray(nameStart + 4),
    ]);
    expect(parseMessage(cut)).toMatchObject({ name: 'Ab' });
  });

  it('reads a status chunk a newer firmware made longer', () => {
    expect(parseMessage(identity({ statusExtra: [9, 9] }))).toMatchObject({
      batteryLevel: 64,
      faceIndex: 4,
    });
  });

  it('refuses one whose chunks are cut short or malformed', () => {
    const whole = identity();
    expect(parseMessage(whole.subarray(0, whole.length - 1))).toBeUndefined();
    // A chunk of size 0 would never end.
    const zero = Uint8Array.from(whole);
    zero[1] = 0;
    expect(parseMessage(zero)).toBeUndefined();
    // The size byte is missing altogether.
    expect(parseMessage(bytes(2))).toBeUndefined();
    // A die info chunk too small for the die type and LED count.
    const shortInfo = Uint8Array.from([
      2,
      ...whole.subarray(1, 16),
      8,
      ...whole.subarray(17, 24),
      ...whole.subarray(25),
    ]);
    expect(parseMessage(shortInfo)).toBeUndefined();
    // A status chunk too small for the face.
    const shortStatus = Uint8Array.from([
      ...whole.subarray(0, whole.length - 5),
      4,
      64,
      2,
      1,
    ]);
    expect(parseMessage(shortStatus)).toBeUndefined();
  });

  it('refuses one whose last chunk claims more bytes than came', () => {
    const longer = identity({ statusExtra: [9, 9] });
    expect(parseMessage(longer.subarray(0, longer.length - 2))).toBeUndefined();
  });

  it('is read whenever the size is not the legacy one', () => {
    const padded = Uint8Array.from([...identity(), 0]);
    expect(parseMessage(padded)).toMatchObject({ dieType: 'd6' });
  });
});

describe('Pixels: face values', () => {
  it('counts from 1, but a d10 from 0 and a percentile die in tens', () => {
    expect(faceValues('d4')).toEqual([1, 2, 3, 4]);
    expect(faceValues('d6')).toEqual([1, 2, 3, 4, 5, 6]);
    expect(faceValues('d6pipped')).toEqual([1, 2, 3, 4, 5, 6]);
    expect(faceValues('d8')).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(faceValues('d10')).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(faceValues('d00')).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 90]);
    expect(faceValues('d12')).toHaveLength(12);
    expect(faceValues('d12')?.[11]).toBe(12);
    expect(faceValues('d20')).toHaveLength(20);
    expect(faceValues('d20')?.[0]).toBe(1);
    expect(faceValues('d20')?.[19]).toBe(20);
  });

  it('has none for Fudge dice and unknown ones', () => {
    expect(faceValues('d6fudge')).toBeUndefined();
    expect(faceValues('unknown')).toBeUndefined();
  });

  it('gives the value of a face index, none for one the die does not have', () => {
    expect(faceValue('d20', 19)).toBe(20);
    expect(faceValue('d10', 0)).toBe(0);
    expect(faceValue('d00', 3)).toBe(30);
    expect(faceValue('d6', 6)).toBeUndefined();
    expect(faceValue('unknown', 0)).toBeUndefined();
  });
});

import { describe, expect, it } from 'vitest';

import { decodeSignal, encodeSignal, minimizeSdp, SignalError } from './signal';
import {
  isSharedRoll,
  parseGuestMessage,
  parseHostMessage,
  resolveRoll,
  sharedRollOf,
  type HostMessage,
  type SharedRoll,
} from './protocol';

const SDP = [
  'v=0',
  'o=- 1 2 IN IP4 127.0.0.1',
  's=-',
  't=0 0',
  'a=extmap:1 urn:x',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
  'a=ice-ufrag:abcd',
  'a=ice-options:trickle',
  'a=sctp-port:5000',
  '',
].join('\r\n');
const SEED = 'ab'.repeat(32);

describe('signals', () => {
  it('round-trips an SDP through a compact code', async () => {
    const code = await encodeSignal('offer', SDP);
    expect(code.startsWith('DB1O')).toBe(true);
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(await decodeSignal(`  ${code}\n`, 'offer')).toBe(minimizeSdp(SDP));
    expect(minimizeSdp(SDP)).not.toContain('extmap');
  });

  it('refuses codes of the wrong kind or format', async () => {
    const answer = await encodeSignal('answer', SDP);
    await expect(decodeSignal(answer, 'offer')).rejects.toEqual(
      new SignalError('kind'),
    );
    await expect(decodeSignal('hello', 'offer')).rejects.toEqual(
      new SignalError('format'),
    );
    await expect(decodeSignal('DB1O!!!!', 'offer')).rejects.toEqual(
      new SignalError('format'),
    );
    const notSdp = await encodeSignal('offer', 'x=1');
    await expect(decodeSignal(notSdp, 'offer')).rejects.toEqual(
      new SignalError('format'),
    );
  });
});

describe('protocol', () => {
  const roll = {
    rollNumber: 1,
    playerId: 'p',
    notation: '2d6',
    faceIndices: [0, 5],
    guestSeeds: [SEED],
    time: 1,
  };

  it('accepts well-formed guest messages and nothing else', () => {
    expect(
      parseGuestMessage(
        JSON.stringify({ type: 'hello', name: 'Al', seed: SEED, id: 'g1' }),
      ),
    ).toMatchObject({ type: 'hello' });
    expect(
      parseGuestMessage(
        JSON.stringify({ type: 'rollRequest', notation: '3d6' }),
      ),
    ).toEqual({ type: 'rollRequest', notation: '3d6' });
    expect(
      parseGuestMessage(
        JSON.stringify({ type: 'hello', name: 'Al', seed: 'short', id: 'g1' }),
      ),
    ).toBeUndefined();
    expect(parseGuestMessage('not json')).toBeUndefined();
    expect(parseGuestMessage('42')).toBeUndefined();
  });

  it('accepts well-formed host messages and nothing else', () => {
    const welcome = {
      type: 'welcome',
      sessionName: 'Game',
      commitment: SEED,
      you: 'g1',
      participants: [{ id: 'h', name: 'Host', colour: '#000' }],
      rolls: [roll],
    };
    expect(parseHostMessage(JSON.stringify(welcome))).toEqual(welcome);
    expect(
      parseHostMessage(JSON.stringify({ ...welcome, commitment: 'x' })),
    ).toBeUndefined();
    expect(
      parseHostMessage(
        JSON.stringify({ type: 'participants', participants: [] }),
      ),
    ).toEqual({ type: 'participants', participants: [] });
    expect(
      parseHostMessage(
        JSON.stringify({ type: 'participants', participants: [{ id: 1 }] }),
      ),
    ).toBeUndefined();
    expect(parseHostMessage(JSON.stringify({ type: 'roll', roll }))).toEqual({
      type: 'roll',
      roll,
    });
    expect(
      parseHostMessage(
        JSON.stringify({ type: 'roll', roll: { ...roll, faceIndices: [-1] } }),
      ),
    ).toBeUndefined();
    expect(
      parseHostMessage(JSON.stringify({ type: 'reveal', seed: SEED })),
    ).toEqual({ type: 'reveal', seed: SEED });
    expect(
      parseHostMessage(JSON.stringify({ type: 'reveal', seed: 'nope' })),
    ).toBeUndefined();
    expect(parseHostMessage(JSON.stringify({ type: 'other' }))).toBeUndefined();
    expect(parseHostMessage('{')).toBeUndefined();
    expect(parseHostMessage('null')).toBeUndefined();
  });

  it('resolves a shared roll into faces, refusing mismatched ones', () => {
    expect(resolveRoll(roll)?.faces.map((f) => f.face)).toEqual([1, 6]);
    expect(resolveRoll({ ...roll, faceIndices: [0] })).toBeUndefined();
    expect(resolveRoll({ ...roll, faceIndices: [0, 6] })).toBeUndefined();
    expect(resolveRoll({ ...roll, notation: 'nonsense' })).toBeUndefined();
  });
});

describe('signal details', () => {
  it('keeps only the lines a data channel needs, in CRLF form', () => {
    expect(
      minimizeSdp(
        'v=0\ns=a=msid lives in the name\na=msid-semantic: WMS\n\na=rtcp-fb:x\na=ssrc:1\na=setup:actpass\n',
      ),
    ).toBe('v=0\r\ns=a=msid lives in the name\r\na=setup:actpass\r\n');
    expect(minimizeSdp(SDP)).toBe(
      [
        'v=0',
        'o=- 1 2 IN IP4 127.0.0.1',
        's=-',
        't=0 0',
        'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
        'a=ice-ufrag:abcd',
        'a=sctp-port:5000',
        '',
      ].join('\r\n'),
    );
  });

  it('round-trips answers too, codes of every length, without padding', async () => {
    for (let extra = 0; extra < 6; extra++) {
      const sdp = `${SDP}a=mid:${'0'.repeat(extra)}\r\n`;
      const answer = await encodeSignal('answer', sdp);
      expect(answer.startsWith('DB1A')).toBe(true);
      expect(answer).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(await decodeSignal(answer, 'answer')).toBe(minimizeSdp(sdp));
    }
  });

  it('checks the length before the kind', async () => {
    await expect(decodeSignal('DB1A', 'offer')).rejects.toEqual(
      new SignalError('format'),
    );
    await expect(decodeSignal('DB1AQ', 'offer')).rejects.toEqual(
      new SignalError('kind'),
    );
  });
});

describe('protocol validation', () => {
  const roll = {
    rollNumber: 1,
    playerId: 'p',
    notation: '2d6',
    faceIndices: [0, 5],
    guestSeeds: [SEED],
    time: 1,
  };
  const participant = { id: 'h', name: 'Host', colour: '#000' };
  const welcome = {
    type: 'welcome',
    sessionName: 'Game',
    commitment: SEED,
    you: 'g1',
    participants: [participant],
    rolls: [roll],
  };
  const hello = { type: 'hello', name: 'Al', seed: SEED, id: 'g1' };
  const guest = (message: object) => parseGuestMessage(JSON.stringify(message));
  const host = (message: object) => parseHostMessage(JSON.stringify(message));

  /** Seeds and commitments that are not exactly 64 lowercase hex digits, the same in an array included. */
  const badHex = [
    `${SEED}0`,
    `0${SEED}`,
    SEED.slice(1),
    SEED.toUpperCase(),
    [SEED],
  ];
  /** Text that is empty, not a string, or one over the limit. */
  const badText = (max: number) => ['', 5, ['Al'], null, 'x'.repeat(max + 1)];

  it('takes text up to its limit', () => {
    expect(guest({ ...hello, name: 'x'.repeat(40) })).toMatchObject({
      name: 'x'.repeat(40),
    });
    expect(guest({ type: 'rollRequest', notation: 'x'.repeat(500) })).toEqual({
      type: 'rollRequest',
      notation: 'x'.repeat(500),
    });
    expect(guest(hello)).toEqual(hello);
  });

  it('refuses a hello with any field wrong', () => {
    for (const name of badText(40))
      expect(guest({ ...hello, name })).toBe(undefined);
    for (const seed of badHex)
      expect(guest({ ...hello, seed })).toBe(undefined);
    for (const id of badText(200))
      expect(guest({ ...hello, id })).toBe(undefined);
    expect(guest({ ...hello, type: 'hi' })).toBe(undefined);
    expect(parseGuestMessage('null')).toBe(undefined);
  });

  it('refuses a roll request without a notation', () => {
    for (const notation of badText(500))
      expect(guest({ type: 'rollRequest', notation })).toBe(undefined);
    expect(guest({ type: 'roll', notation: '3d6' })).toBe(undefined);
  });

  it('refuses a welcome with any field wrong', () => {
    expect(host(welcome)).toEqual(welcome);
    for (const sessionName of badText(200))
      expect(host({ ...welcome, sessionName })).toBe(undefined);
    for (const commitment of badHex)
      expect(host({ ...welcome, commitment })).toBe(undefined);
    for (const you of badText(200))
      expect(host({ ...welcome, you })).toBe(undefined);
    for (const participants of [participant, [participant, { id: 'x' }]])
      expect(host({ ...welcome, participants })).toBe(undefined);
    for (const rolls of [roll, [roll, { ...roll, time: '1' }]])
      expect(host({ ...welcome, rolls })).toBe(undefined);
  });

  it('refuses participants with any field wrong', () => {
    const list = (entry: object) =>
      host({ type: 'participants', participants: [participant, entry] });
    expect(list(participant)).toEqual({
      type: 'participants',
      participants: [participant, participant],
    });
    expect(host({ type: 'participants', participants: participant })).toBe(
      undefined,
    );
    expect(
      list({ ...participant, name: 'x'.repeat(40), colour: 'x'.repeat(20) }),
    ).toBeDefined();
    for (const id of badText(200))
      expect(list({ ...participant, id })).toBe(undefined);
    for (const name of badText(40))
      expect(list({ ...participant, name })).toBe(undefined);
    for (const colour of badText(20))
      expect(list({ ...participant, colour })).toBe(undefined);
    expect(list(null as unknown as object)).toBe(undefined);
  });

  it('refuses a roll with any field wrong', () => {
    const shared = (changes: object) => isSharedRoll({ ...roll, ...changes });
    expect(shared({})).toBe(true);
    expect(shared({ faceIndices: Array.from({ length: 100 }, () => 0) })).toBe(
      true,
    );
    expect(shared({ guestSeeds: [] })).toBe(true);
    for (const rollNumber of [1.5, '1', undefined])
      expect(shared({ rollNumber })).toBe(false);
    for (const playerId of badText(200))
      expect(shared({ playerId })).toBe(false);
    for (const notation of badText(500))
      expect(shared({ notation })).toBe(false);
    for (const faceIndices of [
      '01',
      { length: 1, 0: 0 },
      [0, -1],
      [-1, 0],
      [0, 1.5],
      Array.from({ length: 101 }, () => 0),
    ])
      expect(shared({ faceIndices })).toBe(false);
    for (const guestSeeds of [
      SEED,
      [SEED, 'bad'],
      ['bad', SEED],
      [[SEED]],
      [42],
    ])
      expect(shared({ guestSeeds })).toBe(false);
    for (const time of ['1', undefined]) expect(shared({ time })).toBe(false);
    expect(isSharedRoll(null)).toBe(false);
    expect(host({ type: 'roll', roll: { ...roll, time: '1' } })).toBe(
      undefined,
    );
  });

  it('refuses a reveal of anything but a seed', () => {
    for (const seed of badHex)
      expect(host({ type: 'reveal', seed })).toBe(undefined);
  });
});

describe('what a shared roll carries', () => {
  const roll: SharedRoll = {
    rollNumber: 3,
    playerId: 'p',
    notation: '2d6',
    faceIndices: [5, 5],
    guestSeeds: [SEED],
    time: 1,
  };

  it('sends a steered roll byte for byte like a fair one: the result and nothing else', () => {
    // What the host's own record of a steered roll may hold beside the shared fields.
    const steered = {
      ...roll,
      cheat: 'fudge',
      fudgedFrom: [{ dieId: 'd6', faceIndex: 0, face: 1 }],
      hidden: true,
    } as SharedRoll;
    const message = (r: SharedRoll): string =>
      JSON.stringify({
        type: 'roll',
        roll: sharedRollOf(r),
      } satisfies HostMessage);
    expect(message(steered)).toBe(message(roll));
    expect(message(steered)).toBe(
      '{"type":"roll","roll":{"rollNumber":3,"playerId":"p","notation":"2d6","faceIndices":[5,5],"guestSeeds":["' +
        SEED +
        '"],"time":1}}',
    );
    expect(Object.keys(sharedRollOf(steered))).toEqual([
      'rollNumber',
      'playerId',
      'notation',
      'faceIndices',
      'guestSeeds',
      'time',
    ]);
  });
});

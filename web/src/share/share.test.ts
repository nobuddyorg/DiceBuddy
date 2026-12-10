import { describe, expect, it } from 'vitest';

import { decodeSignal, encodeSignal, minimizeSdp, SignalError } from './signal';
import { parseGuestMessage, parseHostMessage, resolveRoll } from './protocol';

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

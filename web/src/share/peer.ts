// WebRTC plumbing for a shared session: one data channel per guest, offer and answer exchanged by hand (QR or text).
import { encodeSignal, decodeSignal } from './signal';

/** Google's free public STUN server: it only learns the device's public address; rolls never pass through it. */
export const GOOGLE_STUN = 'stun:stun.l.google.com:19302';

export function iceServers(useStun: boolean): RTCIceServer[] {
  return useStun ? [{ urls: GOOGLE_STUN }] : [];
}

/** Waits until every candidate is gathered (no trickle: the whole offer travels in one code), or gives up after a while. */
function gathered(
  connection: RTCPeerConnection,
  timeoutMs = 5000,
): Promise<void> {
  if (connection.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      connection.removeEventListener('icegatheringstatechange', check);
      clearTimeout(timer);
      resolve();
    };
    const check = () => {
      if (connection.iceGatheringState === 'complete') done();
    };
    const timer = setTimeout(done, timeoutMs);
    connection.addEventListener('icegatheringstatechange', check);
  });
}

export interface Pending {
  readonly connection: RTCPeerConnection;
  readonly channel: RTCDataChannel;
  readonly code: string;
}

/** Host side: a new connection with its data channel, and the offer code to show the guest. */
export async function createOffer(useStun: boolean): Promise<Pending> {
  const connection = new RTCPeerConnection({ iceServers: iceServers(useStun) });
  const channel = connection.createDataChannel('dicebuddy', { ordered: true });
  await connection.setLocalDescription(await connection.createOffer());
  await gathered(connection);
  const sdp = connection.localDescription?.sdp ?? '';
  return { connection, channel, code: await encodeSignal('offer', sdp) };
}

/** Host side: completes the connection with the guest's answer code. */
export async function acceptAnswer(
  connection: RTCPeerConnection,
  code: string,
): Promise<void> {
  const sdp = await decodeSignal(code, 'answer');
  await connection.setRemoteDescription({ type: 'answer', sdp });
}

/** Guest side: answers the host's offer code; the channel arrives once the host has the answer. */
export async function answerOffer(
  code: string,
  useStun: boolean,
): Promise<{
  connection: RTCPeerConnection;
  channel: Promise<RTCDataChannel>;
  code: string;
}> {
  const sdp = await decodeSignal(code, 'offer');
  const connection = new RTCPeerConnection({ iceServers: iceServers(useStun) });
  const channel = new Promise<RTCDataChannel>((resolve) => {
    connection.addEventListener('datachannel', (event) =>
      resolve(event.channel),
    );
  });
  await connection.setRemoteDescription({ type: 'offer', sdp });
  await connection.setLocalDescription(await connection.createAnswer());
  await gathered(connection);
  return {
    connection,
    channel,
    code: await encodeSignal('answer', connection.localDescription?.sdp ?? ''),
  };
}

// Offer and answer travel as QR codes or pasted text: the SDP, deflated and base64url-encoded behind a short prefix.

import {
  deflateRaw,
  fromBase64Url,
  inflateRaw,
  toBase64Url,
} from '@/lib/bytes';

export const SIGNAL_PREFIX = 'DB1';

export type SignalKind = 'offer' | 'answer';

/** Lines a data-channel-only connection can do without; dropping them keeps the QR code small enough to scan. */
const DROPPABLE = /^a=(extmap|rtcp-fb|ssrc|msid|ice-options:trickle)/;

export function minimizeSdp(sdp: string): string {
  return sdp
    .split(/\r?\n/)
    .filter((line) => line !== '' && !DROPPABLE.test(line))
    .join('\r\n')
    .concat('\r\n');
}

export async function encodeSignal(
  kind: SignalKind,
  sdp: string,
): Promise<string> {
  const compressed = await deflateRaw(
    new TextEncoder().encode(minimizeSdp(sdp)),
  );
  return `${SIGNAL_PREFIX}${kind === 'offer' ? 'O' : 'A'}${toBase64Url(compressed)}`;
}

export class SignalError extends Error {
  constructor(readonly reason: 'format' | 'kind') {
    super(reason);
  }
}

/** Reads a code back into its SDP; refuses codes that are not DiceBuddy signals or are of the wrong kind. */
export async function decodeSignal(
  code: string,
  expected: SignalKind,
): Promise<string> {
  const text = code.trim();
  if (!text.startsWith(SIGNAL_PREFIX) || text.length < SIGNAL_PREFIX.length + 2)
    throw new SignalError('format');
  const kind = text.charAt(SIGNAL_PREFIX.length);
  if (kind !== (expected === 'offer' ? 'O' : 'A'))
    throw new SignalError('kind');
  let sdp: string;
  try {
    const bytes = await inflateRaw(
      fromBase64Url(text.slice(SIGNAL_PREFIX.length + 1)),
    );
    sdp = new TextDecoder().decode(bytes);
  } catch {
    throw new SignalError('format');
  }
  if (!sdp.startsWith('v=0')) throw new SignalError('format');
  return sdp;
}

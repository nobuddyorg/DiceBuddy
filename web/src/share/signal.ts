// Offer and answer travel as QR codes or pasted text: the SDP, deflated and base64url-encoded behind a short prefix.

export const SIGNAL_PREFIX = 'DB1';

export type SignalKind = 'offer' | 'answer';

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function transform(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  const response = new Response(
    new Blob([bytes as BlobPart]).stream().pipeThrough(stream),
  );
  return new Uint8Array(await response.arrayBuffer());
}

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
  const compressed = await transform(
    new TextEncoder().encode(minimizeSdp(sdp)),
    new CompressionStream('deflate-raw'),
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
  try {
    const bytes = await transform(
      fromBase64Url(text.slice(SIGNAL_PREFIX.length + 1)),
      new DecompressionStream('deflate-raw'),
    );
    const sdp = new TextDecoder().decode(bytes);
    if (!sdp.startsWith('v=0')) throw new SignalError('format');
    return sdp;
  } catch (error) {
    if (error instanceof SignalError) throw error;
    throw new SignalError('format');
  }
}

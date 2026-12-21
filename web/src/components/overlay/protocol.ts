import { formatPool } from '@/engine/notation';
import { rollLuck } from '@/engine/luck';
import { oneIn, rarity, type TotalOdds } from '@/engine/odds';
import {
  cachedRollOdds,
  cachedSumDistribution,
  signedFaces,
} from '@/state/rolls';
import type { RollRecord } from '@/storage/schema';

/**
 * What the main window tells the stream overlay (/overlay/) over a BroadcastChannel: same browser, same origin, no
 * server. A hidden roll goes out as `hidden`, with nothing of its result in it; once uncovered it goes out as a `roll`.
 * An overlay that has just opened (OBS reloads its sources) sends `request`, and the main window answers with the
 * latest roll. Every message is checked on arrival: another page of the origin could post anything on the channel.
 */
export const OVERLAY_CHANNEL = 'dicebuddy-overlay';
export const PROTOCOL_VERSION = 1;

export interface SumResult {
  readonly kind: 'sum';
  readonly total: number;
  readonly exactly: number;
  readonly atLeast: number;
  readonly atMost: number;
  /** The roll's mid-percentile: how many rolls of this pool it beats, ties counting half (engine/luck.ts). */
  readonly luck: number;
}

export interface SymbolResult {
  readonly kind: 'symbols';
  readonly symbols: readonly {
    readonly label: string;
    readonly count: number;
    readonly exactly: number;
    readonly atLeast: number;
    readonly atMost: number;
  }[];
}

export interface RollMessage {
  readonly v: typeof PROTOCOL_VERSION;
  readonly type: 'roll';
  readonly id: string;
  readonly notation: string;
  readonly player?: string;
  readonly faces: readonly (number | string)[];
  readonly result: SumResult | SymbolResult;
}

export interface HiddenMessage {
  readonly v: typeof PROTOCOL_VERSION;
  readonly type: 'hidden';
  readonly id: string;
  readonly notation: string;
  readonly player?: string;
}

export interface RequestMessage {
  readonly v: typeof PROTOCOL_VERSION;
  readonly type: 'request';
}

export type OverlayMessage = RollMessage | HiddenMessage | RequestMessage;

/** Bounds a message has to keep: a roll of the app's largest pools fits easily, anything bigger is not from the app. */
export const MAX_ID = 64;
export const MAX_TEXT = 200;
export const MAX_FACES = 1000;
export const MAX_SYMBOLS = 50;

/** What the overlay hears of a roll; hidden and not uncovered, only that there was one. */
export function rollMessage(
  roll: RollRecord,
  revealed: boolean,
  player?: string,
): RollMessage | HiddenMessage {
  const base: Omit<HiddenMessage, 'type'> = {
    v: PROTOCOL_VERSION,
    id: roll.id,
    notation: formatPool(roll.pool),
    ...(player === undefined ? {} : { player }),
  };
  if (roll.hidden && !revealed) return { ...base, type: 'hidden' };
  const odds = cachedRollOdds(roll);
  const result: SumResult | SymbolResult =
    odds.kind === 'sum'
      ? {
          kind: 'sum',
          total: odds.total.value,
          exactly: odds.total.exactly,
          atLeast: odds.total.atLeast,
          atMost: odds.total.atMost,
          luck: rollLuck({
            total: odds.total.value,
            // A sum result comes from a pool with a sum distribution.
            distribution: cachedSumDistribution(roll.pool)!,
          }).percentile,
        }
      : {
          kind: 'symbols',
          symbols: odds.symbols.map((symbol) => ({
            label: symbol.label,
            count: symbol.value,
            exactly: symbol.exactly,
            atLeast: symbol.atLeast,
            atMost: symbol.atMost,
          })),
        };
  return {
    ...base,
    type: 'roll',
    // A die taken away (the d4 of 1d20-1d4) goes out negative, so the faces the overlay shows add up to the total.
    faces: signedFaces(roll),
    result,
  };
}

const isText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max;
const isId = (value: unknown): value is string =>
  isText(value, MAX_ID) && value.length > 0;
const isProbability = (value: unknown): value is number =>
  typeof value === 'number' && value >= 0 && value <= 1;
const isFace = (value: unknown): value is number | string =>
  Number.isFinite(value) || isText(value, MAX_TEXT);

function sumResult(v: Record<string, unknown>): SumResult | undefined {
  if (
    !Number.isFinite(v.total) ||
    !isProbability(v.exactly) ||
    !isProbability(v.atLeast) ||
    !isProbability(v.atMost) ||
    !isProbability(v.luck)
  )
    return undefined;
  return {
    kind: 'sum',
    total: v.total as number,
    exactly: v.exactly,
    atLeast: v.atLeast,
    atMost: v.atMost,
    luck: v.luck,
  };
}

function symbolResult(v: Record<string, unknown>): SymbolResult | undefined {
  const symbols = v.symbols;
  if (
    !Array.isArray(symbols) ||
    symbols.length < 1 ||
    symbols.length > MAX_SYMBOLS
  )
    return undefined;
  const checked = symbols.map((entry) => {
    const s = Object(entry) as Record<string, unknown>;
    return isText(s.label, MAX_TEXT) &&
      Number.isInteger(s.count) &&
      (s.count as number) >= 0 &&
      isProbability(s.exactly) &&
      isProbability(s.atLeast) &&
      isProbability(s.atMost)
      ? {
          label: s.label,
          count: s.count as number,
          exactly: s.exactly,
          atLeast: s.atLeast,
          atMost: s.atMost,
        }
      : undefined;
  });
  return checked.every((entry) => entry !== undefined)
    ? { kind: 'symbols', symbols: checked }
    : undefined;
}

/**
 * A message as it arrived on the channel, checked and copied field by field (fields it does not know are dropped);
 * undefined for anything malformed, from another version or not from the app.
 */
export function parseOverlayMessage(data: unknown): OverlayMessage | undefined {
  // Object(data): any value as an object whose fields can be read; null and numbers simply have none.
  const v = Object(data) as Record<string, unknown>;
  if (v.v !== PROTOCOL_VERSION) return undefined;
  if (v.type === 'request') return { v: PROTOCOL_VERSION, type: 'request' };
  if (
    !isId(v.id) ||
    !isText(v.notation, MAX_TEXT) ||
    !(v.player === undefined || isText(v.player, MAX_TEXT))
  )
    return undefined;
  const base: Omit<HiddenMessage, 'type'> = {
    v: PROTOCOL_VERSION,
    id: v.id,
    notation: v.notation,
    ...(v.player === undefined ? {} : { player: v.player }),
  };
  if (v.type === 'hidden') return { ...base, type: 'hidden' };
  if (v.type !== 'roll') return undefined;
  if (
    !Array.isArray(v.faces) ||
    v.faces.length > MAX_FACES ||
    !v.faces.every(isFace)
  )
    return undefined;
  const r = Object(v.result) as Record<string, unknown>;
  const result =
    r.kind === 'sum'
      ? sumResult(r)
      : r.kind === 'symbols'
        ? symbolResult(r)
        : undefined;
  if (!result) return undefined;
  return { ...base, type: 'roll', faces: [...v.faces], result };
}

/** What the overlay shows on a hidden roll: nothing until it is uncovered, or a "hidden roll" card in its place. */
export type HiddenChoice = 'wait' | 'placeholder';

/** What the overlay shows after a message: the roll, the placeholder of a hidden one, or nothing. */
export function nextShown(
  shown: RollMessage | HiddenMessage | undefined,
  message: OverlayMessage,
  hidden: HiddenChoice,
): RollMessage | HiddenMessage | undefined {
  if (message.type === 'request') return shown;
  if (message.type === 'roll') return message;
  // A hidden roll is never shown as an older result standing in for it.
  return hidden === 'placeholder' ? message : undefined;
}

/** The rare-roll highlight: the tail it is in and "1 in N", for the rarest figure of the roll; undefined if none is rare. */
export function rareOf(
  result: SumResult | SymbolResult,
): { readonly direction: 'high' | 'low'; readonly oneIn: number } | undefined {
  const figures: readonly TotalOdds[] =
    result.kind === 'sum'
      ? [{ ...result, value: result.total }]
      : result.symbols.map((symbol) => ({ ...symbol, value: symbol.count }));
  const rarest = figures
    .map((figure) => rarity(figure))
    .filter((found) => found.rare)
    .sort((a, b) => a.probability - b.probability)[0];
  return (
    rarest && {
      direction: rarest.direction,
      oneIn: oneIn(rarest.probability),
    }
  );
}

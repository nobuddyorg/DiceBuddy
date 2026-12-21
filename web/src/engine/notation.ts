import {
  customDie,
  diceCount,
  faceList,
  formatModifier,
  isNumericPool,
  isStandardDie,
  MAX_DICE,
  MAX_FACE_VALUE,
  MAX_FACES,
  MAX_MODIFIER,
  MAX_SIDES,
  MAX_SPAN,
  normalizePool,
  poolModifier,
  poolSpan,
  standardDie,
  withModifier,
  type Die,
  type Face,
  type Pool,
  type PoolEntry,
} from './dice';

/** Why a notation was refused, with the character position it was noticed at. */
export type NotationErrorCode =
  | 'empty'
  | 'unexpected'
  | 'sides'
  | 'count'
  | 'tooManyDice'
  | 'faces'
  | 'tooManyFaces'
  | 'fraction'
  | 'faceValue'
  | 'span'
  | 'unknownDie'
  | 'jailedDie'
  | 'modifier'
  | 'subtractSymbols'
  | 'modifierSymbols';

export interface NotationError {
  readonly code: NotationErrorCode;
  readonly position: number;
  /** The text the error is about (the unknown name, the fraction), for the message. */
  readonly text: string;
}

export type ParseResult =
  | { readonly ok: true; readonly pool: Pool }
  | { readonly ok: false; readonly error: NotationError };

/** Looks up a named die by name; jailed dice are known but refused. */
export interface NamedDiceLookup {
  find(
    name: string,
  ): { readonly die: Die; readonly jailed: boolean } | undefined;
}

const NO_NAMED_DICE: NamedDiceLookup = { find: () => undefined };

class NotationFailure extends Error {
  constructor(readonly detail: NotationError) {
    super(detail.code);
  }
}

function fail(code: NotationErrorCode, position: number, text = ''): never {
  throw new NotationFailure({ code, position, text });
}

const INTEGER = /^[+-]?\d+$/;
const NUMBER_LIKE = /^[+-]?(\d+[.,]\d*|\d*[.,]\d+)$/;

/** One face as written: an integer becomes a number, anything else a symbol label. */
export function parseFace(raw: string, position = 0): Face {
  const text = raw.trim();
  if (text === '') fail('faces', position);
  if (NUMBER_LIKE.test(text)) fail('fraction', position, text);
  if (!INTEGER.test(text)) return text;
  const value = Number(text);
  if (Math.abs(value) > MAX_FACE_VALUE) fail('faceValue', position, text);
  return value;
}

class Parser {
  private index = 0;

  constructor(
    private readonly text: string,
    private readonly named: NamedDiceLookup,
  ) {}

  /** Terms joined by `+` or `-`: `2d6+1d8+3`, `1d20-2`, `1d20-1d4`. The first may carry a sign too. */
  parse(): Pool {
    this.skipSpace();
    if (this.atEnd()) fail('empty', 0);
    const entries: PoolEntry[] = [];
    let modifier = 0;
    // Where the first number and the first dice taken away were written: a pool with symbol dice is refused there.
    let numberAt: number | undefined;
    let subtractAt: number | undefined;
    let minus = this.minus();
    for (;;) {
      this.skipSpace();
      const start = this.index;
      const term = this.term();
      if (typeof term === 'number') {
        modifier += minus ? -term : term;
        numberAt ??= start;
      } else if (minus) {
        entries.push({ ...term, negative: true });
        subtractAt ??= start;
      } else {
        entries.push(term);
      }
      this.skipSpace();
      if (this.atEnd()) break;
      const operator = this.peek();
      if (operator !== '+' && operator !== '-')
        fail('unexpected', this.index, operator);
      minus = this.minus();
    }
    // A number on its own is no roll.
    if (entries.length === 0) fail('empty', 0);
    const pool = withModifier(normalizePool({ entries }), modifier);
    if (diceCount(pool) > MAX_DICE) fail('tooManyDice', 0, String(MAX_DICE));
    if (Math.abs(poolModifier(pool)) > MAX_MODIFIER)
      fail('modifier', 0, String(MAX_MODIFIER));
    if (numberAt !== undefined && !isNumericPool(pool))
      fail('modifierSymbols', numberAt);
    if (subtractAt !== undefined && !isNumericPool(pool))
      fail('subtractSymbols', subtractAt);
    if (poolSpan(pool) > MAX_SPAN) fail('span', 0, String(MAX_SPAN));
    return pool;
  }

  /** Reads a `+` or `-` if there is one, and says whether it was a minus. */
  private minus(): boolean {
    const next = this.peek();
    if (next !== '+' && next !== '-') return false;
    this.index++;
    return next === '-';
  }

  /** Dice (`2d6`, `d[1,2]`, `1{Red}`) or a plain number, the modifier. */
  private term(): PoolEntry | number {
    const start = this.index;
    const digits = this.digits();
    this.skipSpace();
    const next = this.peek();
    const dice = next === '{' || next.toLowerCase() === 'd';
    if (!dice) {
      if (digits === '') fail('unexpected', this.index, next);
      return Number(digits);
    }
    const count = digits === '' ? 1 : Number(digits);
    if (count < 1 || count > MAX_DICE) fail('count', start, digits);
    if (next === '{') return { die: this.namedDie(), count };
    this.index++;
    this.skipSpace();
    return { die: this.dieBody(), count };
  }

  private dieBody(): Die {
    const start = this.index;
    if (this.peek() === '[') return this.customFaces();
    if (this.peek() === '%') {
      this.index++;
      return standardDie(100);
    }
    const digits = this.digits();
    if (digits === '') fail('unexpected', this.index, this.peek());
    const sides = Number(digits);
    if (sides < 2 || sides > MAX_SIDES) fail('sides', start, digits);
    return standardDie(sides);
  }

  private customFaces(): Die {
    const open = this.index;
    const close = this.text.indexOf(']', open);
    if (close === -1) fail('unexpected', this.text.length, '');
    const body = this.text.slice(open + 1, close);
    const faces: Face[] = [];
    let offset = open + 1;
    for (const part of body.split(',')) {
      faces.push(parseFace(part, offset));
      offset += part.length + 1;
    }
    if (faces.length > MAX_FACES) fail('tooManyFaces', open, String(MAX_FACES));
    this.index = close + 1;
    return customDie(faces);
  }

  private namedDie(): Die {
    const open = this.index;
    const close = this.text.indexOf('}', open);
    if (close === -1) fail('unexpected', this.text.length, '');
    const name = this.text.slice(open + 1, close).trim();
    const found = this.named.find(name);
    if (!found) fail('unknownDie', open, name);
    if (found.jailed) fail('jailedDie', open, name);
    this.index = close + 1;
    return found.die;
  }

  private digits(): string {
    const start = this.index;
    while (/\d/.test(this.peek())) this.index++;
    return this.text.slice(start, this.index);
  }

  private skipSpace() {
    while (/\s/.test(this.peek())) this.index++;
  }

  private peek(): string {
    return this.text.charAt(this.index);
  }

  private atEnd(): boolean {
    return this.index >= this.text.length;
  }
}

/**
 * Reads `2d6 + 1d8`, `d%`, `3d[1,1,2,2,3,4]`, `2d[★,☐]`, `1{Red d20}`, flat modifiers such as `2d10+1` or `1d20-2` and
 * dice taken away such as `1d20-1d4` into a pool, or says what is wrong and where. Numbers anywhere in the sum are
 * added up into one modifier.
 */
export function parsePool(
  text: string,
  named: NamedDiceLookup = NO_NAMED_DICE,
): ParseResult {
  try {
    return { ok: true, pool: new Parser(text, named).parse() };
  } catch (error) {
    if (error instanceof NotationFailure)
      return { ok: false, error: error.detail };
    throw error;
  }
}

/** One die in notation: `d6`, `d[1,1,2]` or `{Red d20}`. */
export function dieNotation(die: Die): string {
  if (die.name !== undefined) return `{${die.name}}`;
  if (isStandardDie(die)) return die.id;
  return `d${faceList(die.faces)}`;
}

/** One entry in notation, signed when its dice are taken away: `2d6`, `-1d4`. */
export function entryNotation(entry: PoolEntry): string {
  return `${entry.negative ? '-' : ''}${entry.count}${dieNotation(entry.die)}`;
}

/**
 * The pool in short notation, `2d6+1d8+3` or `1d20-1d4`: the dice, then the modifier; parsePool reads it back to the
 * same pool.
 */
export function formatPool(pool: Pool): string {
  return (
    pool.entries
      .map((entry, index) =>
        index > 0 && !entry.negative
          ? `+${entryNotation(entry)}`
          : entryNotation(entry),
      )
      .join('') + formatModifier(poolModifier(pool))
  );
}

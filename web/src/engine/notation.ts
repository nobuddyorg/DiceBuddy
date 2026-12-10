import {
  customDie,
  diceCount,
  faceList,
  isStandardDie,
  MAX_DICE,
  MAX_FACES,
  MAX_SIDES,
  normalizePool,
  standardDie,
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
  | 'unknownDie'
  | 'jailedDie';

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
  return INTEGER.test(text) ? Number(text) : text;
}

class Parser {
  private index = 0;

  constructor(
    private readonly text: string,
    private readonly named: NamedDiceLookup,
  ) {}

  parse(): Pool {
    this.skipSpace();
    if (this.atEnd()) fail('empty', 0);
    const entries: PoolEntry[] = [this.term()];
    this.skipSpace();
    while (!this.atEnd()) {
      if (this.peek() !== '+') fail('unexpected', this.index, this.peek());
      this.index++;
      entries.push(this.term());
      this.skipSpace();
    }
    const pool = normalizePool({ entries });
    if (diceCount(pool) > MAX_DICE) fail('tooManyDice', 0, String(MAX_DICE));
    return pool;
  }

  private term(): PoolEntry {
    this.skipSpace();
    const start = this.index;
    const digits = this.digits();
    const count = digits === '' ? 1 : Number(digits);
    if (count < 1 || count > MAX_DICE) fail('count', start, digits);
    this.skipSpace();
    const next = this.peek();
    if (next === '{') return { die: this.namedDie(), count };
    if (next.toLowerCase() !== 'd') fail('unexpected', this.index, next);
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

/** Reads `2d6 + 1d8`, `d%`, `3d[1,1,2,2,3,4]`, `2d[★,☐]` and `1{Red d20}` into a pool, or says what is wrong and where. */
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

/** The pool in short notation, `2d6+1d8`; parsePool reads it back to the same pool. */
export function formatPool(pool: Pool): string {
  return pool.entries
    .map((entry) => `${entry.count}${dieNotation(entry.die)}`)
    .join('+');
}

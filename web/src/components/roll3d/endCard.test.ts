import { describe, expect, it } from 'vitest';

import { customDie, standardDie, type Die, type Face } from '@/engine/dice';
import de from '@/i18n/de.json';
import en from '@/i18n/en.json';
import { interpolate, resolveTranslationKey } from '@/i18n/translate';
import { rollRecord } from '@/state/rolls';
import type { RollRecord } from '@/storage/schema';

import {
  endCardCaptions,
  endCardLayout,
  endCardLines,
  FILL,
  LINE_HEIGHT,
  MAX_LISTED_FACES,
  MAX_SYMBOLS,
  ROLE_STYLE,
  type EndCardLine,
  type Translate,
} from './endCard';

/** The app's own texts, as the page has them. */
const translator =
  (dictionary: typeof en): Translate =>
  (key, values = {}) =>
    interpolate(resolveTranslationKey(dictionary, key) ?? key, values);
const t = translator(en);

function roll(
  die: Die,
  faces: Face[],
  hidden = false,
  modifier?: number,
): RollRecord {
  return rollRecord({
    id: 'r',
    sessionId: 's',
    time: 1,
    pool: {
      entries: [{ die, count: faces.length }],
      ...(modifier === undefined ? {} : { modifier }),
    },
    results: faces.map((face) => ({
      die,
      faceIndex: die.faces.indexOf(face),
      face,
    })),
    source: 'digital',
    hidden,
  });
}

const texts = (lines: readonly EndCardLine[]) =>
  lines.map((line) => `${line.role}: ${line.text}`);

describe('the end card text', () => {
  it('shows the pool, the total, the faces and how likely it was', () => {
    expect(texts(endCardLines(roll(standardDie(6), [3, 4]), t, 'en'))).toEqual([
      'eyebrow: 2d6',
      'headline: 7',
      'body: 3 + 4',
      'body: Exactly this: 16.7%',
      'body: This or more: 58.3%',
      'brand: DiceBuddy',
    ]);
  });

  it('takes away the faces of dice taken away, so the line adds up', () => {
    const d20 = standardDie(20);
    const d4 = standardDie(4);
    const record = rollRecord({
      id: 'r',
      sessionId: 's',
      time: 1,
      pool: {
        entries: [
          { die: d20, count: 1 },
          { die: d4, count: 1, negative: true },
        ],
        modifier: 1,
      },
      results: [
        { die: d20, faceIndex: 14, face: 15 },
        { die: d4, faceIndex: 2, face: 3 },
      ],
      source: 'digital',
      hidden: false,
    });
    expect(texts(endCardLines(record, t, 'en')).slice(0, 3)).toEqual([
      'eyebrow: 1d20-1d4+1',
      'headline: 13',
      'body: 15 − 3 + 1',
    ]);
  });

  it('calls out a rare result, high or low, instead of the chance of this or more', () => {
    expect(texts(endCardLines(roll(standardDie(6), [6, 6]), t, 'en'))).toEqual([
      'eyebrow: 2d6',
      'headline: 12',
      'body: 6 + 6',
      'body: Exactly this: 2.8%',
      'accent: Rare! About 1 in 36 this high',
      'brand: DiceBuddy',
    ]);
    expect(endCardLines(roll(standardDie(6), [1, 1]), t, 'en').at(-2)).toEqual({
      text: 'Rare! About 1 in 36 this low',
      role: 'accent',
    });
  });

  it('speaks the language and the number format of the page', () => {
    expect(
      texts(
        endCardLines(roll(standardDie(100), [99, 98]), translator(de), 'de'),
      ),
    ).toEqual([
      'eyebrow: 2d100',
      'headline: 197',
      'body: 99 + 98',
      'body: Genau das: 0,04\u00a0%',
      'accent: Selten! Etwa 1 von 1.000 so hoch',
      'brand: DiceBuddy',
    ]);
  });

  it('adds a flat modifier after the faces, so the total adds up', () => {
    expect(
      texts(endCardLines(roll(standardDie(20), [17], false, 3), t, 'en')).slice(
        0,
        3,
      ),
    ).toEqual(['eyebrow: 1d20+3', 'headline: 20', 'body: 17 + 3']);
    expect(
      endCardLines(roll(standardDie(6), [3, 4], false, -1), t, 'en')[2].text,
    ).toBe('3 + 4 − 1');
    const many = Array.from({ length: MAX_LISTED_FACES + 1 }, () => 2);
    expect(
      endCardLines(roll(standardDie(4), many, false, 2), t, 'en')[2].text,
    ).toMatch(/^Exactly this/);
  });

  it('lists the faces only for a handful of dice', () => {
    const one = endCardLines(roll(standardDie(20), [17]), t, 'en');
    expect(texts(one).slice(0, 3)).toEqual([
      'eyebrow: 1d20',
      'headline: 17',
      'body: Exactly this: 5.0%',
    ]);
    const handful = Array.from({ length: MAX_LISTED_FACES }, () => 2);
    expect(endCardLines(roll(standardDie(4), handful), t, 'en')[2].text).toBe(
      handful.join(' + '),
    );
    const many = [...handful, 2];
    expect(endCardLines(roll(standardDie(4), many), t, 'en')[2].text).toMatch(
      /^Exactly this/,
    );
  });

  it('counts each symbol of a symbol pool, the first few of them', () => {
    const die = customDie(['★', '☐']);
    expect(texts(endCardLines(roll(die, ['★', '★']), t, 'en'))).toEqual([
      'eyebrow: 2d[★,☐]',
      'title: 2 × ★',
      'body: Exactly this: 25.0%',
      'title: 0 × ☐',
      'body: Exactly this: 25.0%',
      'brand: DiceBuddy',
    ]);
    const many = customDie(['a', 'b', 'c', 'd', 'e']);
    const lines = endCardLines(roll(many, ['a', 'b']), t, 'en');
    expect(lines.filter((line) => line.role === 'title')).toHaveLength(
      MAX_SYMBOLS,
    );
  });

  it('never shows the result of a hidden roll', () => {
    const hidden = roll(standardDie(6), [6, 6], true);
    const lines = endCardLines(hidden, t, 'en');
    expect(texts(lines)).toEqual([
      'eyebrow: 2d6',
      'headline: ?',
      'body: Rolled hidden – the result stays a secret.',
      'brand: DiceBuddy',
    ]);
    expect(lines.some((line) => /12|6 \+ 6|%/.test(line.text))).toBe(false);
  });
});

/** Every character the same width, so the sums are easy. */
const mono = (text: string, size: number) => text.length * size * 0.5;

describe('the end card layout', () => {
  const lines: EndCardLine[] = [
    { text: '2d6', role: 'eyebrow' },
    { text: '7', role: 'headline' },
    { text: 'Exactly this', role: 'body' },
    { text: 'DiceBuddy', role: 'brand' },
  ];

  it('stacks the lines centred, each in its role’s size and weight', () => {
    const placed = endCardLayout(lines, 1000, 1000, mono);
    const sizes = lines.map((line) => ROLE_STYLE[line.role].size * 1000);
    const block = sizes.reduce((sum, size) => sum + size * LINE_HEIGHT, 0);
    expect(placed.map((line) => line.size)).toEqual(sizes);
    expect(placed.map((line) => line.weight)).toEqual([600, 700, 500, 600]);
    expect(placed.map((line) => line.x)).toEqual([500, 500, 500, 500]);
    expect(placed.map((line) => line.text)).toEqual(
      lines.map((line) => line.text),
    );
    expect(placed.map((line) => line.role)).toEqual(
      lines.map((line) => line.role),
    );
    // Centred: as much room above the first line as below the last.
    const top = placed[0].y - (sizes[0] * LINE_HEIGHT) / 2;
    const bottom = placed[3].y + (sizes[3] * LINE_HEIGHT) / 2;
    expect(top).toBeCloseTo((1000 - block) / 2, 9);
    expect(bottom).toBeCloseTo(1000 - top, 9);
    // Each line below the one before, by half of each one's room.
    for (let i = 1; i < placed.length; i++)
      expect(placed[i].y - placed[i - 1].y).toBeCloseTo(
        ((sizes[i - 1] + sizes[i]) * LINE_HEIGHT) / 2,
        9,
      );
  });

  it('sizes the text by the shorter side, so a tall card has room', () => {
    const tall = endCardLayout(lines, 400, 1000, mono);
    expect(tall[1].size).toBeCloseTo(ROLE_STYLE.headline.size * 400, 9);
    const wide = endCardLayout(lines, 1000, 400, mono);
    expect(wide[1].size).toBeCloseTo(ROLE_STYLE.headline.size * 400, 9);
    expect(wide[1].x).toBe(500);
    expect(tall[1].x).toBe(200);
  });

  it('shrinks the whole block to fit a card it would overflow', () => {
    const crowded = Array.from({ length: 12 }, (_, i): EndCardLine => ({
      text: `${i}`,
      role: 'title',
    }));
    const placed = endCardLayout(crowded, 600, 600, mono);
    const first = placed[0];
    const last = placed.at(-1)!;
    const top = first.y - (first.size * LINE_HEIGHT) / 2;
    const bottom = last.y + (last.size * LINE_HEIGHT) / 2;
    expect(bottom - top).toBeCloseTo(600 * FILL, 9);
    expect(top).toBeCloseTo((600 * (1 - FILL)) / 2, 9);
    expect(first.size).toBeLessThan(ROLE_STYLE.title.size * 600);
  });

  it('shrinks a line too wide for the card, and only that line', () => {
    const long: EndCardLine[] = [
      { text: 'x'.repeat(80), role: 'body' },
      { text: 'short', role: 'body' },
    ];
    const placed = endCardLayout(long, 1000, 1000, mono);
    expect(mono(placed[0].text, placed[0].size)).toBeCloseTo(1000 * FILL, 9);
    expect(placed[1].size).toBe(ROLE_STYLE.body.size * 1000);
    // Its room stays the same: the lines do not move for it.
    expect(placed[1].y - placed[0].y).toBeCloseTo(
      ROLE_STYLE.body.size * 1000 * LINE_HEIGHT,
      9,
    );
  });

  it('keeps a line that just fits at full size', () => {
    const size = ROLE_STYLE.body.size * 1000;
    const exact = 'x'.repeat(30);
    const [placed] = endCardLayout(
      [{ text: exact, role: 'body' }],
      1000,
      1000,
      (text, px) =>
        text.length === exact.length ? 1000 * FILL : mono(text, px),
    );
    expect(placed.size).toBe(size);
  });

  it('shrinks a line just over the width, and leaves one that measures nothing', () => {
    const [over, empty] = endCardLayout(
      [
        { text: 'over', role: 'body' },
        { text: '', role: 'body' },
      ],
      1000,
      1000,
      (text) => (text ? 1000 * FILL * 1.05 : 0),
    );
    expect(over.size).toBeCloseTo((ROLE_STYLE.body.size * 1000) / 1.05, 9);
    expect(empty.size).toBe(ROLE_STYLE.body.size * 1000);
  });

  it('makes a rare result stand out: bolder than the body, and a touch larger', () => {
    const [body, accent] = endCardLayout(
      [
        { text: 'Exactly this', role: 'body' },
        { text: 'Rare!', role: 'accent' },
      ],
      1000,
      1000,
      () => 0,
    );
    expect(accent.weight).toBe(700);
    expect(accent.weight).toBeGreaterThan(body.weight);
    expect(accent.size).toBeCloseTo(60, 9);
    expect(accent.size).toBeGreaterThan(body.size);
  });

  it('measures each line at its size and weight', () => {
    const asked: [string, number, number][] = [];
    endCardLayout(lines, 1000, 1000, (text, size, weight) => {
      asked.push([text, size, weight]);
      return 0;
    });
    expect(asked).toEqual(
      lines.map((line) => [
        line.text,
        ROLE_STYLE[line.role].size * 1000,
        ROLE_STYLE[line.role].weight,
      ]),
    );
  });
});

describe('the clip captions', () => {
  it('say what the end card says, without the brand, for the whole clip', () => {
    const lines = endCardLines(roll(standardDie(6), [3, 4]), t, 'en');
    expect(endCardCaptions(lines)).toBe(
      'WEBVTT\n\n00:00:00.000 --> 00:01:00.000\n' +
        '2d6 · 7 · 3 + 4 · Exactly this: 16.7% · This or more: 58.3%\n',
    );
  });

  it('escape what cue text cannot hold as it is', () => {
    expect(
      endCardCaptions([
        { text: 'a < b & c <i>', role: 'title' },
        { text: 'DiceBuddy', role: 'brand' },
      ]),
    ).toBe(
      'WEBVTT\n\n00:00:00.000 --> 00:01:00.000\na &lt; b &amp; c &lt;i>\n',
    );
  });

  it('keep a hidden roll hidden', () => {
    const lines = endCardLines(roll(standardDie(6), [6, 6], true), t, 'en');
    expect(endCardCaptions(lines)).toContain(
      '2d6 · ? · Rolled hidden – the result stays a secret.',
    );
  });
});

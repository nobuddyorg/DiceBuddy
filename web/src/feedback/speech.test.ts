import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { RollOdds } from '@/engine/odds';
import {
  interpolate,
  resolveTranslationKey,
  translateCount,
} from '@/i18n/translate';
import de from '@/i18n/de.json';
import en from '@/i18n/en.json';

import {
  DEFAULT_RATE,
  localVoices,
  MAX_RATE,
  MAX_SPOKEN_DICE,
  MAX_VOICE_ID,
  MIN_RATE,
  normalizeRate,
  normalizeVoice,
  pickVoice,
  PREVIEW_ROLL,
  rollPhrase,
  speaks,
  type SpokenRoll,
  type VoiceLike,
  type Words,
} from './speech';

const words = (dictionary: typeof en, locale: string): Words => ({
  t: (key, values = {}) =>
    interpolate(resolveTranslationKey(dictionary, key) ?? key, values),
  tCount: (key, count, values = {}) =>
    translateCount(
      dictionary,
      key,
      count,
      values,
      new Intl.NumberFormat(locale),
      new Intl.PluralRules(locale),
    ),
  locale,
});
const english = words(en, 'en-US');
const german = words(de, 'de-DE');

const sum = (value: number, exactly: number): RollOdds => ({
  kind: 'sum',
  total: { value, exactly, atLeast: 0.5, atMost: 0.5 },
});
const twelve: SpokenRoll = {
  hidden: false,
  faces: [6, 6],
  modifier: 0,
  odds: sum(12, 1 / 36),
};
const plain = { dice: false };
const withDice = { dice: true };

describe('a roll read aloud', () => {
  it('says the total and its chance in plain words', () => {
    expect(rollPhrase(twelve, english, plain)).toBe(
      'Total 12. Chance of exactly this: 2.8 percent.',
    );
    expect(rollPhrase(twelve, german, plain)).toBe(
      'Summe 12. Chance auf genau das: 2,8 Prozent.',
    );
  });

  it('reads each die when asked, joined as the language joins a list', () => {
    const three = { ...twelve, faces: [6, 5, 1], odds: sum(12, 0.116) };
    expect(rollPhrase(three, english, withDice)).toBe(
      'Total 12. 3 dice: 6, 5, and 1. Chance of exactly this: 11.6 percent.',
    );
    expect(rollPhrase(three, german, withDice)).toBe(
      'Summe 12. 3 Würfel: 6, 5 und 1. Chance auf genau das: 11,6 Prozent.',
    );
  });

  it('says one die in the singular', () => {
    const one = { hidden: false, modifier: 0, faces: [4], odds: sum(4, 1 / 6) };
    expect(rollPhrase(one, english, withDice)).toBe(
      'Total 4. 1 die: 4. Chance of exactly this: 16.7 percent.',
    );
    expect(rollPhrase(one, german, withDice)).toBe(
      'Summe 4. 1 Würfel: 4. Chance auf genau das: 16,7 Prozent.',
    );
  });

  it('writes numbers the way the locale does', () => {
    const big = {
      hidden: false,
      modifier: 0,
      faces: [1234, 1],
      odds: sum(1235, 0.5),
    };
    expect(rollPhrase(big, english, withDice)).toBe(
      'Total 1,235. 2 dice: 1,234 and 1. Chance of exactly this: 50 percent.',
    );
    expect(rollPhrase(big, german, withDice)).toBe(
      'Summe 1.235. 2 Würfel: 1.234 und 1. Chance auf genau das: 50 Prozent.',
    );
  });

  it('reads a modifier after the dice, so the total adds up', () => {
    const up = {
      hidden: false,
      faces: [6, 7],
      modifier: 1,
      odds: sum(14, 0.04),
    };
    expect(rollPhrase(up, english, withDice)).toBe(
      'Total 14. 2 dice: 6 and 7, plus 1. Chance of exactly this: 4 percent.',
    );
    expect(rollPhrase(up, german, withDice)).toBe(
      'Summe 14. 2 Würfel: 6 und 7, plus 1. Chance auf genau das: 4 Prozent.',
    );
    const down = { hidden: false, faces: [3], modifier: -2, odds: sum(1, 0.1) };
    expect(rollPhrase(down, english, withDice)).toBe(
      'Total 1. 1 die: 3, minus 2. Chance of exactly this: 10 percent.',
    );
    expect(rollPhrase(down, german, withDice)).toBe(
      'Summe 1. 1 Würfel: 3, minus 2. Chance auf genau das: 10 Prozent.',
    );
    const below = { ...down, modifier: -1500, odds: sum(-1497, 0.1) };
    expect(rollPhrase(below, english, withDice)).toBe(
      'Total -1,497. 1 die: 3, minus 1,500. Chance of exactly this: 10 percent.',
    );
  });

  it('reads only the total of a roll with a modifier when the dice are not asked for', () => {
    const up = {
      hidden: false,
      faces: [6, 7],
      modifier: 1,
      odds: sum(14, 0.04),
    };
    expect(rollPhrase(up, english, plain)).toBe(
      'Total 14. Chance of exactly this: 4 percent.',
    );
  });

  it('leaves the dice out past the limit, however they were asked for', () => {
    const faces = Array<number>(MAX_SPOKEN_DICE).fill(1);
    const most = { hidden: false, modifier: 0, faces, odds: sum(20, 0.25) };
    expect(rollPhrase(most, english, withDice)).toContain(
      `${MAX_SPOKEN_DICE} dice: 1, 1,`,
    );
    const many = { ...most, faces: [...faces, 1], odds: sum(21, 0.25) };
    expect(rollPhrase(many, english, withDice)).toBe(
      'Total 21. Chance of exactly this: 25 percent.',
    );
  });

  it('reads the decimals a small chance needs, and a vanishing one as under the smallest it shows', () => {
    expect(
      rollPhrase({ ...twelve, odds: sum(3, 0.000032) }, english, plain),
    ).toBe('Total 3. Chance of exactly this: 0.0032 percent.');
    expect(rollPhrase({ ...twelve, odds: sum(3, 1e-12) }, english, plain)).toBe(
      'Total 3. Chance of exactly this: under 0.000001 percent.',
    );
    expect(rollPhrase({ ...twelve, odds: sum(3, 1e-12) }, german, plain)).toBe(
      'Summe 3. Chance auf genau das: unter 0,000001 Prozent.',
    );
    expect(rollPhrase({ ...twelve, odds: sum(1, 1) }, english, plain)).toBe(
      'Total 1. Chance of exactly this: 100 percent.',
    );
  });

  it('reads symbol dice as the count of each symbol, and their faces as they are', () => {
    const symbols: SpokenRoll = {
      hidden: false,
      faces: ['Hit', 'Blank', 'Hit'],
      modifier: 0,
      odds: {
        kind: 'symbols',
        symbols: [
          { label: 'Hit', value: 2, exactly: 0.3, atLeast: 0.4, atMost: 0.9 },
          { label: 'Blank', value: 1, exactly: 0.4, atLeast: 0.7, atMost: 0.8 },
        ],
      },
    };
    expect(rollPhrase(symbols, english, plain)).toBe('Hit: 2 and Blank: 1.');
    expect(rollPhrase(symbols, german, withDice)).toBe(
      'Hit: 2 und Blank: 1. 3 Würfel: Hit, Blank und Hit.',
    );
  });

  it('never says anything of a hidden roll', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 20 }), { minLength: 1 }),
        fc.boolean(),
        (faces, dice) => {
          const total = faces.reduce((a, b) => a + b, 0);
          const hidden = {
            hidden: true,
            modifier: 0,
            faces,
            odds: sum(total, 0.1),
          };
          expect(rollPhrase(hidden, english, { dice })).toBeUndefined();
          expect(rollPhrase(hidden, german, { dice })).toBeUndefined();
        },
      ),
    );
  });
});

describe('the preview in Settings', () => {
  it('reads 3 and 4 on two six-sided dice, as rolled', () => {
    expect(rollPhrase(PREVIEW_ROLL, english, withDice)).toBe(
      'Total 7. 2 dice: 3 and 4. Chance of exactly this: 16.7 percent.',
    );
    expect(PREVIEW_ROLL).toEqual({
      hidden: false,
      faces: [3, 4],
      modifier: 0,
      odds: {
        kind: 'sum',
        total: { value: 7, exactly: 1 / 6, atLeast: 7 / 12, atMost: 7 / 12 },
      },
    });
  });
});

const voice = (overrides: Partial<VoiceLike>): VoiceLike => ({
  voiceURI: 'voice',
  name: 'Voice',
  lang: 'en-US',
  localService: true,
  default: false,
  ...overrides,
});

describe('the voice', () => {
  it('speaks a language by the first part of its tag, in any case and with either separator', () => {
    expect(speaks(voice({ lang: 'de-DE' }), 'de')).toBe(true);
    expect(speaks(voice({ lang: 'DE_at' }), 'de')).toBe(true);
    expect(speaks(voice({ lang: 'de' }), 'de')).toBe(true);
    expect(speaks(voice({ lang: 'en-GB' }), 'de')).toBe(false);
    expect(speaks(voice({ lang: 'dee-DE' }), 'de')).toBe(false);
  });

  it('is never one that reads on a server', () => {
    const remote = voice({
      voiceURI: 'cloud',
      localService: false,
      default: true,
    });
    const local = voice({ voiceURI: 'here' });
    const german = voice({ voiceURI: 'hier', lang: 'de-DE' });
    expect(localVoices([remote, local, german], 'en')).toEqual([local]);
    expect(pickVoice([remote], 'en', 'cloud')).toBeUndefined();
    expect(pickVoice([remote, local], 'en', 'cloud')).toBe(local);
  });

  it('is the chosen one, else the default one, else the first that speaks the language', () => {
    const first = voice({ voiceURI: 'first' });
    const usual = voice({ voiceURI: 'usual', default: true });
    const chosen = voice({ voiceURI: 'chosen' });
    const voices = [first, usual, chosen];
    expect(pickVoice(voices, 'en', 'chosen')).toBe(chosen);
    expect(pickVoice(voices, 'en', '')).toBe(usual);
    expect(pickVoice(voices, 'en', 'gone')).toBe(usual);
    expect(pickVoice([first, chosen], 'en', '')).toBe(first);
  });

  it('is not the chosen one when it does not speak the language', () => {
    const anna = voice({ voiceURI: 'anna', lang: 'de-DE' });
    const sam = voice({ voiceURI: 'sam' });
    expect(pickVoice([anna, sam], 'en', 'anna')).toBe(sam);
    expect(pickVoice([anna, sam], 'de', 'anna')).toBe(anna);
    expect(pickVoice([sam], 'de', '')).toBeUndefined();
  });
});

describe('the stored choices', () => {
  it('keep a speed in reach, and read anything else as the normal one', () => {
    expect(normalizeRate(1.3)).toBe(1.3);
    expect(normalizeRate(MIN_RATE)).toBe(MIN_RATE);
    expect(normalizeRate(MAX_RATE)).toBe(MAX_RATE);
    expect(normalizeRate(0.1)).toBe(MIN_RATE);
    expect(normalizeRate(5)).toBe(MAX_RATE);
    expect(normalizeRate(Infinity)).toBe(DEFAULT_RATE);
    expect(normalizeRate(Number.NaN)).toBe(DEFAULT_RATE);
    expect(normalizeRate('1.5')).toBe(DEFAULT_RATE);
    expect(DEFAULT_RATE).toBe(1);
  });

  it('keep a voice id up to its limit, and read anything else as no choice', () => {
    expect(normalizeVoice('urn:voice')).toBe('urn:voice');
    expect(normalizeVoice('v'.repeat(MAX_VOICE_ID))).toBe(
      'v'.repeat(MAX_VOICE_ID),
    );
    expect(normalizeVoice('v'.repeat(MAX_VOICE_ID + 1))).toBe('');
    expect(normalizeVoice(undefined)).toBe('');
    expect(normalizeVoice(42)).toBe('');
  });
});

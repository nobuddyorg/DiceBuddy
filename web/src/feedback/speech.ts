import type { Face } from '@/engine/dice';
import type { RollOdds } from '@/engine/odds';
import type {
  Language,
  TranslationKey,
  TranslationValues,
} from '@/i18n/I18nProvider';
import { percentDigits } from '@/lib/format';

type Translate = (key: TranslationKey, values?: TranslationValues) => string;

/** The words to read a roll in: the app's `t` and the locale its numbers are written for. */
export interface Words {
  readonly t: Translate;
  readonly locale: string;
}

/** What is read of a roll. A hidden roll is never read, whatever else it carries. */
export interface SpokenRoll {
  readonly hidden: boolean;
  readonly faces: readonly Face[];
  /** The pool's flat modifier (`2d10+1`), 0 for none; the total in `odds` already holds it. */
  readonly modifier: number;
  readonly odds: RollOdds;
}

/** Past this many dice, each die is not read even when asked for: the total says what a list of 30 faces would not. */
export const MAX_SPOKEN_DICE = 20;

/** The speed a voice reads at, as a multiple of its normal one: slow enough to follow, fast enough not to wait. */
export const MIN_RATE = 0.5;
export const MAX_RATE = 2;
export const DEFAULT_RATE = 1;

/** A voice's id is kept up to this length; a longer one was not written by a browser. */
export const MAX_VOICE_ID = 500;

/**
 * A roll as one or a few spoken sentences, in plain words: "Total 14. 2 dice: 6 and 7, plus 1. Chance of exactly this:
 * 4 percent." Numbers in the locale's form, "percent" instead of "%", a list read with "and", a modifier read after the
 * dice as "plus 1" or "minus 2" so the total adds up. None for a hidden roll.
 */
export function rollPhrase(
  roll: SpokenRoll,
  words: Words,
  options: { readonly dice: boolean },
): string | undefined {
  if (roll.hidden) return undefined;
  const { t, locale } = words;
  const number = new Intl.NumberFormat(locale);
  const { odds, faces } = roll;
  const parts =
    odds.kind === 'sum'
      ? [t('speech.total', { total: number.format(odds.total.value) })]
      : [
          t('speech.symbols', {
            list: list(
              odds.symbols.map((symbol) =>
                t('speech.symbol', {
                  label: symbol.label,
                  count: number.format(symbol.value),
                }),
              ),
              locale,
            ),
          }),
        ];
  if (options.dice && faces.length <= MAX_SPOKEN_DICE) {
    const one = new Intl.PluralRules(locale).select(faces.length) === 'one';
    const shown = list(
      faces.map((face) =>
        typeof face === 'number' ? number.format(face) : face,
      ),
      locale,
    );
    const { modifier } = roll;
    const amount = number.format(Math.abs(modifier));
    parts.push(
      t(one ? 'speech.dice_one' : 'speech.dice', {
        count: number.format(faces.length),
        faces:
          modifier > 0
            ? t('speech.plus', { faces: shown, modifier: amount })
            : modifier < 0
              ? t('speech.minus', { faces: shown, modifier: amount })
              : shown,
      }),
    );
  }
  if (odds.kind === 'sum') parts.push(chance(odds.total.exactly, locale, t));
  return parts.join(' ');
}

/** "2.8 percent"; one too small to show in six decimals is read as under the smallest it can show. */
function chance(probability: number, locale: string, t: Translate): string {
  const digits = percentDigits(probability);
  const percent = probability * 100;
  const format = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(
      value,
    );
  return Number(percent.toFixed(digits)) === 0
    ? t('speech.chanceUnder', { percent: format(10 ** -digits) })
    : t('speech.chance', { percent: format(percent) });
}

/** What Settings reads to try a voice: 3 and 4 on two six-sided dice. */
export const PREVIEW_ROLL: SpokenRoll = {
  hidden: false,
  faces: [3, 4],
  modifier: 0,
  odds: {
    kind: 'sum',
    total: { value: 7, exactly: 1 / 6, atLeast: 7 / 12, atMost: 7 / 12 },
  },
};

/** "6, 6, and 1" / "6, 6 und 1", as the language joins a list (the format's default: "and", written out). */
function list(items: readonly string[], locale: string): string {
  return new Intl.ListFormat(locale).format(items);
}

/** What the app needs of a SpeechSynthesisVoice: a stand-in in the tests, the browser's own in the app. */
export interface VoiceLike {
  readonly voiceURI: string;
  readonly name: string;
  readonly lang: string;
  readonly localService: boolean;
  readonly default: boolean;
}

/** Whether the voice speaks the language: its tag's first part, in any case and with "-" or "_" ("de-DE", "de_AT"). */
export function speaks(voice: VoiceLike, language: Language): boolean {
  return voice.lang.toLowerCase().split(/[-_]/)[0] === language;
}

/**
 * The voices that may read in the language: only those the browser marks as on this device. A voice that is not local
 * sends the text to a server, and nothing leaves the device (issue #1).
 */
export function localVoices<V extends VoiceLike>(
  voices: readonly V[],
  language: Language,
): V[] {
  return voices.filter(
    (voice) => voice.localService && speaks(voice, language),
  );
}

/**
 * The voice to read with: the one chosen in Settings while it is on this device and speaks the language, else the
 * system's default one, else the first. None when no local voice speaks the language: then nothing is read.
 */
export function pickVoice<V extends VoiceLike>(
  voices: readonly V[],
  language: Language,
  chosen: string,
): V | undefined {
  const usable = localVoices(voices, language);
  return (
    usable.find((voice) => voice.voiceURI === chosen) ??
    usable.find((voice) => voice.default) ??
    usable[0]
  );
}

/** A stored speed, kept within reach; anything but a number reads at the normal speed. */
export function normalizeRate(value: unknown): number {
  // Number.isFinite holds only for a number, without converting text as the global isFinite would.
  return Number.isFinite(value)
    ? Math.min(MAX_RATE, Math.max(MIN_RATE, value as number))
    : DEFAULT_RATE;
}

/** A stored voice id; anything else, or one too long to be a browser's, is no choice (the default voice). */
export function normalizeVoice(value: unknown): string {
  return typeof value === 'string' && value.length <= MAX_VOICE_ID ? value : '';
}

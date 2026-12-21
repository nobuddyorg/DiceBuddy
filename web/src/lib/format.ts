import type { Bin } from '@/engine/bins';
import type { Face } from '@/engine/dice';

/** The smallest chance six decimals of a percent show: 0.000001 %. */
const SMALLEST_SHOWN = 1e-8;

/**
 * A probability as a percentage with as many decimals as it needs to not read as 0 % or 100 %. Past six decimals
 * (100 sixes on 100d6) it says so, "< 0.000001 %", rather than round a possible result to an impossible one.
 */
export function formatPercent(probability: number, locale: string): string {
  const format = (value: number, digits: number) =>
    new Intl.NumberFormat(locale, {
      style: 'percent',
      minimumFractionDigits: 1,
      maximumFractionDigits: digits,
    }).format(value);
  // Within half the smallest step of 0 % or 100 %, six decimals round onto it.
  const shown = Number((probability * 100).toFixed(6));
  if (probability > 0 && shown === 0) return `< ${format(SMALLEST_SHOWN, 6)}`;
  if (probability < 1 && shown === 100)
    return `> ${format(1 - SMALLEST_SHOWN, 6)}`;
  return format(probability, percentDigits(probability));
}

/** A share in whole percent, as a slider, a setting or a tolerance shows it: 35 %, 100 %. */
export function formatWholePercent(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(value);
}

/** One decimal for ordinary values, more for tiny ones or ones next to certainty (0.0032 %, 99.97 %). */
export function percentDigits(probability: number): number {
  const distance = Math.min(probability, 1 - probability);
  if (distance <= 0 || distance >= 0.001) return 1;
  return Math.min(6, Math.ceil(-Math.log10(distance)) - 1);
}

export function formatNumber(
  value: number,
  locale: string,
  maximumFractionDigits = 2,
): string {
  if (!Number.isFinite(value)) return '∞';
  return new Intl.NumberFormat(locale, { maximumFractionDigits }).format(value);
}

/**
 * A p-value with up to `digits` decimals, but never a non-zero one rounded to 0: "p = 0" would claim the result is
 * impossible under a fair die. Smaller ones keep their first digit (0.00004), and past six decimals they go to
 * scientific notation (3E-9) rather than a long run of zeros.
 */
export function formatPValue(
  value: number,
  locale: string,
  digits: number,
): string {
  // Stryker disable next-line EqualityOperator: exactly 10^-digits reads the same either way (0.001).
  if (value === 0 || value >= 10 ** -digits)
    return formatNumber(value, locale, digits);
  return new Intl.NumberFormat(locale, {
    maximumSignificantDigits: 1,
    notation: value < 1e-6 ? 'scientific' : 'standard',
  }).format(value);
}

/** An expected count: one decimal (3.4), but a small one keeps its first digit (0.02) instead of reading as 0. */
export function formatExpectedCount(value: number, locale: string): string {
  // Stryker disable next-line ConditionalExpression,EqualityOperator: an expected count is never negative, and 0 reads "0" either way.
  if (value > 0 && value < 0.05)
    return new Intl.NumberFormat(locale, {
      maximumSignificantDigits: 1,
    }).format(value);
  return formatNumber(value, locale, 1);
}

/** A deviation with its sign: +0.8, −1.2, 0. */
export function formatSigned(
  value: number,
  locale: string,
  maximumFractionDigits = 2,
): string {
  const rounded = Number(value.toFixed(maximumFractionDigits));
  if (rounded === 0) return formatNumber(0, locale);
  const text = formatNumber(Math.abs(rounded), locale, maximumFractionDigits);
  // Stryker disable next-line EqualityOperator: rounded is never 0 here (returned above), so > 0 and >= 0 agree.
  return rounded > 0 ? `+${text}` : `−${text}`;
}

/** A pool's modifier as the last term of a sum, after a number: " + 1", " − 2"; nothing for none. */
export function formatModifierTerm(modifier: number, locale: string): string {
  if (modifier === 0) return '';
  const text = formatNumber(Math.abs(modifier), locale);
  // Stryker disable next-line EqualityOperator: modifier is never 0 here (returned above), so > 0 and >= 0 agree.
  return modifier > 0 ? ` + ${text}` : ` − ${text}`;
}

/** A face as shown for its die: `3`, or `−3` for a die taken away (the d4 of `1d20-1d4`), `−(−1)` for a face below 0. */
export function formatFace(face: Face, negative = false): string {
  if (!negative) return String(face);
  return typeof face === 'number' && face < 0 ? `−(${face})` : `−${face}`;
}

/** Subtotals as one sum: "17 + 1,183 + 214", one below 0 taken away rather than added: "15 − 3". */
export function formatSum(values: readonly number[], locale: string): string {
  return values
    .map((value, index) => {
      const text = formatNumber(Math.abs(value), locale);
      if (index === 0) return value < 0 ? `−${text}` : text;
      return value < 0 ? ` − ${text}` : ` + ${text}`;
    })
    .join('');
}

/** A range of totals as a chart bar's name: "7", "1,300–1,349", or "≤ 799" / "≥ 1,850" for the open ends. */
export function formatBin(bin: Bin, locale: string): string {
  const from = formatNumber(bin.from, locale);
  const to = formatNumber(bin.to, locale);
  if (bin.from === bin.to) return from;
  if (bin.tail === 'low') return `≤ ${to}`;
  if (bin.tail === 'high') return `≥ ${from}`;
  return `${from}–${to}`;
}

/** The short name under a chart's axis: a range by where it starts ("1,300"), an open end as in formatBin. */
export function formatBinTick(bin: Bin, locale: string): string {
  return bin.tail ? formatBin(bin, locale) : formatNumber(bin.from, locale);
}

/** A probability as a percentage with as many decimals as it needs to not read as 0 % or 100 %. */
export function formatPercent(probability: number, locale: string): string {
  const digits = percentDigits(probability);
  return new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: digits,
  }).format(probability);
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

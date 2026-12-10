import { describe, expect, it } from 'vitest';

import {
  formatNumber,
  formatPercent,
  formatSigned,
  percentDigits,
} from './format';

describe('format', () => {
  it('shows percentages with the decimals they need', () => {
    expect(formatPercent(1 / 6, 'en')).toBe('16.7%');
    expect(formatPercent(1 / 6, 'de')).toBe('16,7\u00a0%');
    expect(formatPercent(0.000032, 'en')).toBe('0.0032%');
    expect(formatPercent(0.99997, 'en')).toBe('99.997%');
    expect(formatPercent(1, 'en')).toBe('100.0%');
    expect(formatPercent(0, 'en')).toBe('0.0%');
    expect(percentDigits(0.5)).toBe(1);
  });

  it('formats numbers and signed deviations', () => {
    expect(formatNumber(1234.567, 'en')).toBe('1,234.57');
    expect(formatNumber(1234.567, 'de')).toBe('1.234,57');
    expect(formatNumber(Infinity, 'en')).toBe('∞');
    expect(formatSigned(0.8, 'en')).toBe('+0.8');
    expect(formatSigned(-1.25, 'en')).toBe('−1.25');
    expect(formatSigned(0.001, 'en')).toBe('0');
  });
});

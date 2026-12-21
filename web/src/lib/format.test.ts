import { describe, expect, it } from 'vitest';

import {
  formatBin,
  formatBinTick,
  formatExpectedCount,
  formatFace,
  formatModifierTerm,
  formatNumber,
  formatPercent,
  formatPValue,
  formatSigned,
  formatSum,
  formatWholePercent,
  percentDigits,
} from './format';

describe('format', () => {
  it('never rounds a p-value that is not 0 down to 0', () => {
    expect(formatPValue(0.0104, 'en', 3)).toBe('0.01');
    expect(formatPValue(0.0104, 'en', 4)).toBe('0.0104');
    expect(formatPValue(0.001, 'en', 3)).toBe('0.001');
    expect(formatPValue(0.00049, 'en', 3)).toBe('0.0005');
    expect(formatPValue(0.000042, 'de', 4)).toBe('0,00004');
    expect(formatPValue(0.000001, 'en', 3)).toBe('0.000001');
    expect(formatPValue(3.2e-9, 'en', 3)).toBe('3E-9');
    expect(formatPValue(0, 'en', 3)).toBe('0');
    expect(formatPValue(1, 'en', 3)).toBe('1');
  });

  it('shows percentages with the decimals they need', () => {
    expect(formatPercent(1 / 6, 'en')).toBe('16.7%');
    expect(formatPercent(1 / 6, 'de')).toBe('16,7\u00a0%');
    expect(formatPercent(0.000032, 'en')).toBe('0.0032%');
    expect(formatPercent(0.99997, 'en')).toBe('99.997%');
    expect(formatPercent(1, 'en')).toBe('100.0%');
    expect(formatPercent(0, 'en')).toBe('0.0%');
    expect(percentDigits(0.5)).toBe(1);
  });

  it("shows a share in whole percent, in the reader's own way", () => {
    expect(formatWholePercent(0.354, 'en')).toBe('35%');
    expect(formatWholePercent(0.355, 'en')).toBe('36%');
    expect(formatWholePercent(1, 'de')).toBe('100\u00a0%');
    expect(formatWholePercent(0.004, 'fr')).toBe('0\u00a0%');
  });

  it('says a chance is under the smallest it can show rather than round it to 0 or 100 %', () => {
    // 100 sixes on 100d6: possible, so never 0.0 %.
    expect(formatPercent(6 ** -100, 'en')).toBe('< 0.000001%');
    expect(formatPercent(1 - 1e-12, 'en')).toBe('> 99.999999%');
    expect(formatPercent(4.9e-9, 'de')).toBe('< 0,000001\u00a0%');
    // From half the smallest step on, six decimals show it.
    expect(formatPercent(6e-9, 'en')).toBe('0.000001%');
    expect(formatPercent(1 - 6e-9, 'en')).toBe('99.999999%');
    expect(formatPercent(4e-9, 'en')).toBe('< 0.000001%');
    expect(formatPercent(1 - 4e-9, 'en')).toBe('> 99.999999%');
    expect(formatPercent(1e-8, 'en')).toBe('0.000001%');
    expect(formatPercent(0, 'en')).toBe('0.0%');
    expect(formatPercent(1, 'en')).toBe('100.0%');
  });

  it('adds decimals only below a tenth of a percent from 0 or 100 %', () => {
    // Certain and impossible need none: 0.0 % and 100.0 % are exact.
    expect(percentDigits(0)).toBe(1);
    expect(percentDigits(1)).toBe(1);
    expect(percentDigits(0.001)).toBe(1);
    expect(percentDigits(0.0005)).toBe(3);
    expect(percentDigits(1 - 0.0005)).toBe(3);
    expect(percentDigits(0.00005)).toBe(4);
    expect(percentDigits(1e-12)).toBe(6);
  });

  it('formats numbers and signed deviations', () => {
    expect(formatNumber(1234.567, 'en')).toBe('1,234.57');
    expect(formatNumber(1234.567, 'de')).toBe('1.234,57');
    expect(formatNumber(Infinity, 'en')).toBe('∞');
    expect(formatNumber(-Infinity, 'de')).toBe('∞');
    expect(formatNumber(Number.NaN, 'en')).toBe('∞');
    expect(formatSigned(0.8, 'en')).toBe('+0.8');
    expect(formatSigned(-1.25, 'en')).toBe('−1.25');
    expect(formatSigned(0.001, 'en')).toBe('0');
  });

  it('writes a modifier as the last term of a sum', () => {
    expect(formatModifierTerm(1, 'en')).toBe(' + 1');
    expect(formatModifierTerm(-2, 'en')).toBe(' − 2');
    expect(formatModifierTerm(1000, 'de')).toBe(' + 1.000');
    expect(formatModifierTerm(0, 'en')).toBe('');
  });

  it('shows the face of a die taken away with a minus sign', () => {
    expect(formatFace(3)).toBe('3');
    expect(formatFace('★')).toBe('★');
    expect(formatFace(-1)).toBe('-1');
    expect(formatFace(3, true)).toBe('−3');
    expect(formatFace(0, true)).toBe('−0');
    expect(formatFace(-1, true)).toBe('−(-1)');
  });

  it('writes subtotals as one sum, taking away those below 0', () => {
    expect(formatSum([17, 1183, 214], 'en')).toBe('17 + 1,183 + 214');
    expect(formatSum([15, -3], 'en')).toBe('15 − 3');
    expect(formatSum([-3, 15], 'de')).toBe('−3 + 15');
    expect(formatSum([0, 0], 'en')).toBe('0 + 0');
    expect(formatSum([], 'en')).toBe('');
  });

  it('never shows a small expected count as 0', () => {
    expect(formatExpectedCount(3.44, 'en')).toBe('3.4');
    expect(formatExpectedCount(0.05, 'en')).toBe('0.1');
    expect(formatExpectedCount(0.049, 'en')).toBe('0.05');
    expect(formatExpectedCount(0.0123, 'en')).toBe('0.01');
    expect(formatExpectedCount(0.0004, 'de')).toBe('0,0004');
    expect(formatExpectedCount(0, 'en')).toBe('0');
    expect(formatExpectedCount(1234.56, 'de')).toBe('1.234,6');
  });

  it('names ranges of totals', () => {
    expect(formatBin({ from: 7, to: 7 }, 'en')).toBe('7');
    expect(formatBin({ from: 1300, to: 1349 }, 'en')).toBe('1,300–1,349');
    expect(formatBin({ from: 1300, to: 1349 }, 'de')).toBe('1.300–1.349');
    expect(formatBin({ from: 47, to: 799, tail: 'low' }, 'en')).toBe('≤ 799');
    expect(formatBin({ from: 1850, to: 2630, tail: 'high' }, 'en')).toBe(
      '≥ 1,850',
    );
    expect(formatBinTick({ from: 1300, to: 1349 }, 'en')).toBe('1,300');
    expect(formatBinTick({ from: 6, to: 6, tail: 'low' }, 'en')).toBe('6');
    expect(formatBinTick({ from: 47, to: 799, tail: 'low' }, 'en')).toBe(
      '≤ 799',
    );
  });
});

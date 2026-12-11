import { describe, expect, it } from 'vitest';

import type { Cents } from '../shared/money.js';
import { centsToDecimal, decimalToCents, toUtcMs } from './mappers.js';

describe('money mappers (SPEC-005, ADR-0004)', () => {
  it.each<[string, number, string]>([
    ['0', 0, '0.00'],
    ['0.01', 1, '0.01'],
    ['12300.5', 1_230_050, '12300.50'],
    ['12300.50', 1_230_050, '12300.50'],
    ['0.29', 29, '0.29'],
    ['1.13', 113, '1.13'],
    ['9999999999.99', 999_999_999_999, '9999999999.99'],
  ])('AC-005.1: "%s" ↔ %i cents ↔ "%s"', (decimal, cents, canonical) => {
    expect(decimalToCents(decimal)).toBe(cents);
    expect(centsToDecimal(cents as Cents)).toBe(canonical);
    expect(decimalToCents(centsToDecimal(cents as Cents))).toBe(cents);
  });

  it.each([
    '1e3',
    '1.234',
    '',
    'abc',
    '-1.00',
    ' 1.00',
    '1.',
    '.5',
    '01.00',
    '10000000000.00',
    'NaN',
    'Infinity',
  ])('AC-005.1: rejects %j', (value) => {
    expect(() => decimalToCents(value)).toThrow();
  });

  it('rejects cents that are not safe non-negative integers', () => {
    expect(() => centsToDecimal(1.5 as Cents)).toThrow();
    expect(() => centsToDecimal(-1 as Cents)).toThrow();
  });
});

describe('toUtcMs', () => {
  it('keeps the instant and truncates to milliseconds', () => {
    expect(toUtcMs('2026-12-01T09:00:00.123456Z').toISOString()).toBe('2026-12-01T09:00:00.123Z');
    const date = new Date('2026-12-01T09:00:00.123Z');
    expect(toUtcMs(date).getTime()).toBe(date.getTime());
  });

  it('rejects invalid dates', () => {
    expect(() => toUtcMs('not a date')).toThrow();
  });
});

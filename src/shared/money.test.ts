import { describe, expect, it } from 'vitest';

import { parseMoneyInput } from './money.js';

describe('parseMoneyInput (docs/specs/README.md money rule, AC-008.1)', () => {
  it.each<[unknown, number]>([
    [0, 0],
    ['0', 0],
    [0.29, 29],
    [1.13, 113],
    [12300.5, 1_230_050],
    ['12300.50', 1_230_050],
    [9_999_999_999.99, 999_999_999_999],
  ])('accepts %j as %i cents', (input, cents) => {
    expect(parseMoneyInput(input)).toBe(cents);
  });

  it.each<unknown>([
    -1,
    '-1',
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '1e3',
    1e21,
    1.005,
    '1.005',
    '',
    'abc',
    null,
    undefined,
    {},
    [],
    true,
    '01',
    '10000000000',
  ])('rejects %j', (input) => {
    expect(parseMoneyInput(input)).toBeNull();
  });
});

import type { Brand } from './types.js';

export type Cents = Brand<number, 'Cents'>;

export const MAX_CENTS = 999_999_999_999 as Cents;

export function isCents(value: number): value is Cents {
  return Number.isSafeInteger(value) && value >= 0 && value <= MAX_CENTS;
}

export function toCents(value: number): Cents {
  if (!isCents(value)) {
    throw new RangeError('Not a valid amount in cents');
  }
  return value;
}

const DECIMAL = /^(0|[1-9][0-9]{0,9})(?:\.([0-9]{1,2}))?$/;

export function parseDecimalCents(value: string): Cents | null {
  const match = DECIMAL.exec(value);
  if (match === null) {
    return null;
  }
  const [, units = '0', fraction = ''] = match;
  const cents = Number(units) * 100 + Number(fraction.padEnd(2, '0'));
  return isCents(cents) ? cents : null;
}

export function formatCents(cents: Cents): string {
  if (!isCents(cents)) {
    throw new RangeError('Not a valid amount in cents');
  }
  return `${String(Math.trunc(cents / 100))}.${String(cents % 100).padStart(2, '0')}`;
}

export function parseMoneyInput(value: unknown): Cents | null {
  if (typeof value === 'number') {
    // Parse the decimal text, never value * 100: 0.29 * 100 is 28.999… in floating point.
    return Number.isFinite(value) ? parseDecimalCents(String(value)) : null;
  }
  if (typeof value === 'string') {
    return parseDecimalCents(value);
  }
  return null;
}

export function centsToNumber(cents: Cents): number {
  return cents / 100;
}

export const addCents = (a: Cents, b: Cents): Cents => toCents(a + b);

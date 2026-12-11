import { type Cents, formatCents, parseDecimalCents } from '../shared/money.js';

export function decimalToCents(value: string): Cents {
  const cents = parseDecimalCents(value);
  if (cents === null) {
    throw new RangeError('Not a valid DECIMAL(12,2) amount');
  }
  return cents;
}

export function centsToDecimal(cents: Cents): string {
  return formatCents(cents);
}

export function toUtcMs(value: Date | string): Date {
  const date = new Date(value);
  const time = date.getTime();
  if (Number.isNaN(time)) {
    throw new RangeError('Not a valid timestamp');
  }
  return new Date(time);
}

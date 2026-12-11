import { v7 as uuidv7, validate } from 'uuid';

import type { Uuid } from './types.js';

export type IdGenerator = () => Uuid;

export const newId: IdGenerator = () => uuidv7() as Uuid;

export function parseUuid(value: unknown): Uuid | null {
  // MySQL compares CHAR(36) ascii_bin byte by byte, PostgreSQL's uuid type ignores case: lower-casing makes them agree.
  return typeof value === 'string' && validate(value) ? (value.toLowerCase() as Uuid) : null;
}

import { sql } from 'kysely';

export const rawQuery = (table: string) => sql.raw(`SELECT * FROM ${table}`);
export const literal = (value: string) => sql.lit(value);

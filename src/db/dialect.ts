import { type Expression, type SqlBool, sql } from 'kysely';

import type { Dialect } from '../shared/types.js';

// Backslash means different things in MySQL and PostgreSQL string literals; '!' escapes the same way in both.
const ESCAPE = '!';

export function likeLiteral(term: string): string {
  return term.replace(/[!%_]/g, (char) => `${ESCAPE}${char}`);
}

export interface DialectHelpers {
  containsInsensitive(column: string, term: string): Expression<SqlBool>;
}

export function dialectHelpers(dialect: Dialect): DialectHelpers {
  return { containsInsensitive: (column, term) => containsInsensitive(dialect, column, term) };
}

export function containsInsensitive(dialect: Dialect, column: string, term: string): Expression<SqlBool> {
  const pattern = `%${likeLiteral(term)}%`;
  return dialect === 'postgres'
    ? sql<SqlBool>`${sql.ref(column)} ILIKE ${pattern} ESCAPE ${ESCAPE}`
    : sql<SqlBool>`${sql.ref(column)} LIKE ${pattern} ESCAPE ${ESCAPE}`;
}

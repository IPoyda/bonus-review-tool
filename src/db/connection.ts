import { Kysely, MysqlDialect, PostgresDialect, sql, type Transaction } from 'kysely';
import { createPool } from 'mysql2';
import pg from 'pg';

import type { Dialect } from '../shared/types.js';
import { dialectHelpers, type DialectHelpers } from './dialect.js';
import type { DB } from './types.js';

export interface DatabaseHandle {
  readonly dialect: Dialect;
  readonly db: Kysely<DB>;
  readonly helpers: DialectHelpers;
  close(): Promise<void>;
}

export type Executor = Kysely<DB> | Transaction<DB>;

export type ModuleExecutor<Tables> = Kysely<Tables> | Transaction<Tables>;

export function scopeTo<Tables>(executor: Executor): ModuleExecutor<Tables> {
  // Only a type cast: lint, not the compiler, keeps a module to its own table types (ADR-0001).
  return executor as unknown as ModuleExecutor<Tables>;
}

export interface ConnectionOptions {
  readonly poolSize?: number;
}

export function mysqlConnectionOptions(url: string) {
  const parsed = new URL(url);
  return {
    host: decodeURIComponent(parsed.hostname),
    port: parsed.port === '' ? 3306 : Number(parsed.port),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: decodeURIComponent(parsed.pathname.slice(1)),
    allowPublicKeyRetrieval: parsed.searchParams.get('allowPublicKeyRetrieval') === 'true',
  };
}

export function createDatabaseHandle(
  dialect: Dialect,
  url: string,
  options: ConnectionOptions = {},
): DatabaseHandle {
  const poolSize = options.poolSize ?? 10;
  const db =
    dialect === 'postgres'
      ? new Kysely<DB>({
          dialect: new PostgresDialect({
            pool: new pg.Pool({ connectionString: url, max: poolSize, options: '-c TimeZone=UTC' }),
          }),
        })
      : new Kysely<DB>({
          dialect: new MysqlDialect({
            pool: createPool({
              ...mysqlConnectionOptions(url),
              connectionLimit: poolSize,
              charset: 'utf8mb4',
              // Timestamps are UTC; without 'Z' mysql2 converts them with the host's time zone.
              timezone: 'Z',
              dateStrings: false,
              // DECIMAL and BIGINT stay strings, so money never passes through a float (ADR-0004, C1).
              decimalNumbers: false,
              supportBigNumbers: true,
              bigNumberStrings: true,
              multipleStatements: false,
            }),
          }),
        });
  return { dialect, db, helpers: dialectHelpers(dialect), close: () => db.destroy() };
}

export async function ping(handle: DatabaseHandle): Promise<'up' | 'down'> {
  try {
    await sql`SELECT 1`.execute(handle.db);
    return 'up';
  } catch {
    return 'down';
  }
}

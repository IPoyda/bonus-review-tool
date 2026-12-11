import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import { sql, type Kysely } from 'kysely';

import type { Dialect } from '../shared/types.js';
import type { DatabaseHandle } from './connection.js';

export const MIGRATIONS_ROOT = path.resolve(import.meta.dirname, '..', '..', 'migrations');

const FILE_NAME = /^(\d{4})_([a-z0-9_]+)\.sql$/;
const LOCK_NAME = 'bonus_review_tool_migrations';
const LOCK_TIMEOUT_SECONDS = 60;

export interface MigrationInfo {
  readonly version: number;
  readonly name: string;
  readonly checksum: string;
}

interface MigrationFile extends MigrationInfo {
  readonly statement: string;
}

export class MigrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MigrationError';
  }
}

export interface Migrator {
  status(): Promise<{ applied: MigrationInfo[]; pending: MigrationInfo[] }>;
  up(): Promise<MigrationInfo[]>;
}

function normalize(content: string): string {
  return content.replace(/\r\n/g, '\n');
}

function statementOf(fileName: string, content: string): string {
  const withoutComments = content
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n')
    .trim();
  const statement = withoutComments.replace(/;\s*$/, '');
  if (statement === '') {
    throw new MigrationError(`${fileName}: contains no statement`);
  }
  if (statement.includes(';')) {
    throw new MigrationError(
      `${fileName}: contains more than one statement (one DDL statement per file, SPEC-004)`,
    );
  }
  return statement;
}

export async function readMigrations(dialect: Dialect, root = MIGRATIONS_ROOT): Promise<MigrationFile[]> {
  const dir = path.join(root, dialect);
  const names = (await readdir(dir)).filter((name) => name.endsWith('.sql')).sort();
  const files: MigrationFile[] = [];
  for (const fileName of names) {
    const match = FILE_NAME.exec(fileName);
    if (match === null) {
      throw new MigrationError(`${fileName}: name must look like 0001_snake_case.sql`);
    }
    const content = normalize(await readFile(path.join(dir, fileName), 'utf8'));
    files.push({
      version: Number(match[1]),
      name: match[2] ?? '',
      checksum: createHash('sha256').update(content).digest('hex'),
      statement: statementOf(fileName, content),
    });
  }
  files.forEach((file, index) => {
    if (file.version !== index + 1) {
      throw new MigrationError(
        `migrations/${dialect}: expected version ${String(index + 1)}, found ${String(file.version)}`,
      );
    }
  });
  return files;
}

const CREATE_SCHEMA_MIGRATIONS: Record<Dialect, string> = {
  postgres: `CREATE TABLE IF NOT EXISTS schema_migrations (
  version integer NOT NULL,
  name varchar(255) NOT NULL,
  checksum char(64) NOT NULL,
  applied_at timestamptz(3) NOT NULL,
  CONSTRAINT pk_schema_migrations PRIMARY KEY (version)
)`,
  mysql: `CREATE TABLE IF NOT EXISTS schema_migrations (
  version INT NOT NULL,
  name VARCHAR(255) NOT NULL,
  checksum CHAR(64) NOT NULL,
  applied_at DATETIME(3) NOT NULL,
  CONSTRAINT pk_schema_migrations PRIMARY KEY (version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_ci`,
};

interface AppliedRow {
  version: number | string;
  name: string;
  checksum: string;
}

type Untyped = Kysely<Record<string, never>>;

export function createMigrator(handle: DatabaseHandle, options: { root?: string } = {}): Migrator {
  const { dialect } = handle;
  const root = options.root ?? MIGRATIONS_ROOT;

  async function applied(db: Untyped): Promise<AppliedRow[]> {
    await sql.raw(CREATE_SCHEMA_MIGRATIONS[dialect]).execute(db);
    const result =
      await sql<AppliedRow>`SELECT version, name, checksum FROM schema_migrations ORDER BY version`.execute(
        db,
      );
    return result.rows.map((row) => ({
      ...row,
      version: Number(row.version),
      checksum: row.checksum.trim(),
    }));
  }

  function verify(files: readonly MigrationFile[], rows: readonly AppliedRow[]): void {
    for (const row of rows) {
      const file = files.find((candidate) => candidate.version === row.version);
      if (file === undefined) {
        throw new MigrationError(
          `migration ${String(row.version)} (${row.name}) is applied but its file is missing`,
        );
      }
      if (file.checksum !== row.checksum) {
        throw new MigrationError(
          `checksum mismatch for applied migration ${String(row.version)} (${row.name}): applied migrations are immutable`,
        );
      }
    }
  }

  async function withLock<T>(work: (db: Untyped) => Promise<T>): Promise<T> {
    return (handle.db as unknown as Untyped).connection().execute(async (db) => {
      if (dialect === 'postgres') {
        await sql`SELECT pg_advisory_lock(hashtext(${LOCK_NAME}))`.execute(db);
      } else {
        // An advisory lock: two migrate runs (e.g. two deploy jobs) cannot apply the same migration at once.
        const result = await sql<{
          locked: number | null;
        }>`SELECT GET_LOCK(${LOCK_NAME}, ${LOCK_TIMEOUT_SECONDS}) AS locked`.execute(db);
        if (Number(result.rows[0]?.locked) !== 1) {
          throw new MigrationError('could not acquire the migration lock');
        }
      }
      try {
        return await work(db);
      } finally {
        if (dialect === 'postgres') {
          await sql`SELECT pg_advisory_unlock(hashtext(${LOCK_NAME}))`.execute(db);
        } else {
          await sql`SELECT RELEASE_LOCK(${LOCK_NAME})`.execute(db);
        }
      }
    });
  }

  const info = ({ version, name, checksum }: MigrationInfo): MigrationInfo => ({ version, name, checksum });

  return {
    async status() {
      const files = await readMigrations(dialect, root);
      const rows = await applied(handle.db as unknown as Untyped);
      verify(files, rows);
      const appliedVersions = new Set(rows.map((row) => Number(row.version)));
      return {
        applied: files.filter((file) => appliedVersions.has(file.version)).map(info),
        pending: files.filter((file) => !appliedVersions.has(file.version)).map(info),
      };
    },

    async up() {
      const files = await readMigrations(dialect, root);
      return withLock(async (db) => {
        const rows = await applied(db);
        verify(files, rows);
        const done = new Set(rows.map((row) => Number(row.version)));
        const ran: MigrationInfo[] = [];
        for (const file of files.filter((candidate) => !done.has(candidate.version))) {
          const record = sql`INSERT INTO schema_migrations (version, name, checksum, applied_at)
            VALUES (${file.version}, ${file.name}, ${file.checksum}, ${new Date()})`;
          if (dialect === 'postgres') {
            await sql`BEGIN`.execute(db);
            try {
              await sql.raw(file.statement).execute(db);
              await record.execute(db);
              await sql`COMMIT`.execute(db);
            } catch (error) {
              await sql`ROLLBACK`.execute(db);
              throw error;
            }
          } else {
            await sql.raw(file.statement).execute(db);
            await record.execute(db);
          }
          ran.push(info(file));
        }
        return ran;
      });
    },
  };
}

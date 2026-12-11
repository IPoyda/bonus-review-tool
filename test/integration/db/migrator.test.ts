import { cp, mkdtemp, readdir, rm, writeFile, appendFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { sql } from 'kysely';
import { afterEach, describe, expect, it } from 'vitest';

import type { DatabaseHandle } from '../../../src/db/connection.js';
import { createMigrator, MIGRATIONS_ROOT, readMigrations } from '../../../src/db/migrator.js';
import { seed } from '../../../src/db/seeds/seed.js';
import { DIALECTS } from '../../../src/shared/types.js';
import { openDatabase, resetDatabase } from '../../helpers/databases.js';

const NEXT_VERSION = (await readMigrations('mysql')).length + 1;
const NEXT = String(NEXT_VERSION).padStart(4, '0');

async function copyOfMigrations(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'brt-migrations-'));
  await cp(MIGRATIONS_ROOT, dir, { recursive: true });
  return dir;
}

async function tableCount(handle: DatabaseHandle): Promise<number> {
  const scope = handle.dialect === 'postgres' ? sql`table_schema = 'public'` : sql`table_schema = DATABASE()`;
  const result = await sql<{
    n: unknown;
  }>`SELECT COUNT(*) AS n FROM information_schema.tables WHERE ${scope}`.execute(handle.db);
  return Number(result.rows[0]?.n);
}

describe('migration files', () => {
  it('are paired: the same versions and names exist for both dialects', async () => {
    const [pg, my] = await Promise.all(DIALECTS.map((dialect) => readMigrations(dialect)));
    expect(pg?.map(({ version, name }) => `${String(version)}_${name}`)).toEqual(
      my?.map(({ version, name }) => `${String(version)}_${name}`),
    );
    expect(pg?.length).toBe((await readdir(path.join(MIGRATIONS_ROOT, 'postgres'))).length);
  });
});

for (const dialect of DIALECTS) {
  describe(`migrator [${dialect}]`, () => {
    const temps: string[] = [];
    afterEach(async () => {
      await Promise.all(temps.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
    });

    it('AC-004.1: a second run applies nothing, and seeding twice inserts nothing the second time', async () => {
      const handle = openDatabase(dialect, 1);
      try {
        expect(await createMigrator(handle).up()).toEqual([]);
        expect((await createMigrator(handle).status()).pending).toEqual([]);
        await resetDatabase(handle);
        const first = await seed(handle);
        const second = await seed(handle);
        expect(first.inserted).toEqual({
          users: 4,
          teams: 3,
          employees: 10,
          cycles: 2,
          team_budgets: 6,
          allocations: 12,
        });
        expect(Object.values(second.inserted).every((n) => n === 0)).toBe(true);
      } finally {
        await handle.close();
      }
    });

    it('AC-004.4: an edited applied migration stops the run before anything executes', async () => {
      const handle = openDatabase(dialect, 1);
      const dir = await copyOfMigrations();
      temps.push(dir);
      try {
        await appendFile(path.join(dir, dialect, '0002_create_teams.sql'), '\n-- an innocent-looking edit\n');
        await writeFile(
          path.join(dir, dialect, `${NEXT}_create_probe.sql`),
          'CREATE TABLE probe (id INT NOT NULL);\n',
        );
        await writeFile(
          path.join(dir, dialect === 'mysql' ? 'postgres' : 'mysql', `${NEXT}_create_probe.sql`),
          'CREATE TABLE probe (id INT NOT NULL);\n',
        );
        const before = await tableCount(handle);
        await expect(createMigrator(handle, { root: dir }).up()).rejects.toThrow(
          /checksum mismatch.*immutable/,
        );
        expect(await tableCount(handle)).toBe(before);
        await expect(createMigrator(handle, { root: dir }).status()).rejects.toThrow(
          /checksum mismatch.*immutable/,
        );
      } finally {
        await handle.close();
      }
    });

    it('a failed migration is not recorded, and the next run resumes at that file (review 2)', async () => {
      const handle = openDatabase(dialect, 1);
      const dir = await copyOfMigrations();
      temps.push(dir);
      const file = path.join(dir, dialect, `${NEXT}_create_probe_resume.sql`);
      try {
        await writeFile(
          path.join(dir, dialect === 'mysql' ? 'postgres' : 'mysql', `${NEXT}_create_probe_resume.sql`),
          'SELECT 1;\n',
        );
        await writeFile(file, 'CREATE TABLE probe_resume (id NO_SUCH_TYPE NOT NULL);\n');
        await expect(createMigrator(handle, { root: dir }).up()).rejects.toThrow(
          /NO_SUCH_TYPE|no_such_type/i,
        );
        expect((await createMigrator(handle, { root: dir }).status()).pending.map((m) => m.version)).toEqual([
          NEXT_VERSION,
        ]);

        await writeFile(file, 'CREATE TABLE probe_resume (id INT NOT NULL);\n');
        expect((await createMigrator(handle, { root: dir }).up()).map((m) => m.version)).toEqual([
          NEXT_VERSION,
        ]);
      } finally {
        await sql`DROP TABLE IF EXISTS probe_resume`.execute(handle.db);
        await sql`DELETE FROM schema_migrations WHERE version = ${NEXT_VERSION}`.execute(handle.db);
        await handle.close();
      }
    });

    it('two migrators racing apply each pending migration exactly once (DB-level lock)', async () => {
      const [a, b] = [openDatabase(dialect, 1), openDatabase(dialect, 1)];
      const dir = await copyOfMigrations();
      temps.push(dir);
      try {
        for (const d of DIALECTS) {
          await writeFile(
            path.join(dir, d, `${NEXT}_create_probe_race.sql`),
            'CREATE TABLE probe_race (id INT NOT NULL);\n',
          );
        }
        const [ranA, ranB] = await Promise.all([
          createMigrator(a, { root: dir }).up(),
          createMigrator(b, { root: dir }).up(),
        ]);
        expect([...ranA, ...ranB].map((m) => m.version)).toEqual([NEXT_VERSION]);
      } finally {
        await sql`DROP TABLE IF EXISTS probe_race`.execute(a.db);
        await sql`DELETE FROM schema_migrations WHERE version = ${NEXT_VERSION}`.execute(a.db);
        await Promise.all([a.close(), b.close()]);
      }
    });

    it('rejects a migration file with more than one statement (MySQL DDL commits implicitly)', async () => {
      const handle = openDatabase(dialect, 1);
      const dir = await copyOfMigrations();
      temps.push(dir);
      try {
        await writeFile(
          path.join(dir, dialect, `${NEXT}_two_statements.sql`),
          'CREATE TABLE probe_a (id INT NOT NULL);\nCREATE TABLE probe_b (id INT NOT NULL);\n',
        );
        const before = await tableCount(handle);
        await expect(createMigrator(handle, { root: dir }).up()).rejects.toThrow(/more than one statement/);
        expect(await tableCount(handle)).toBe(before);
      } finally {
        await handle.close();
      }
    });
  });
}

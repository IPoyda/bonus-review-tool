import { sql, type Kysely } from 'kysely';
import { expect, it } from 'vitest';

import type { DatabaseHandle } from '../../../src/db/connection.js';
import { containsInsensitive } from '../../../src/db/dialect.js';
import { classifyDbError, type DbErrorKind } from '../../../src/db/errors.js';
import type { DB } from '../../../src/db/types.js';
import { createUnitOfWork } from '../../../src/db/unit-of-work.js';
import { newId } from '../../../src/shared/ids.js';
import { describeOnBothDialects } from '../../helpers/databases.js';

const NOW = new Date('2026-12-01T09:00:00.123Z');

async function expectDbError(promise: Promise<unknown>, kind: DbErrorKind): Promise<void> {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error, 'expected the database to reject the write').toBeDefined();
  expect(classifyDbError(error)).toBe(kind);
}

async function insertTeam(db: Kysely<DB>): Promise<string> {
  const id = newId();
  await db
    .insertInto('teams')
    .values({ id, name: 'Team', manager_user_id: newId(), created_at: NOW })
    .execute();
  return id;
}

async function insertEmployee(db: Kysely<DB>, teamId: string, name: string, email: string): Promise<string> {
  const id = newId();
  await db
    .insertInto('employees')
    .values({
      id,
      name,
      email,
      title: null,
      team_id: teamId,
      base_salary: '50000.00',
      rating: null,
      created_at: NOW,
    })
    .execute();
  return id;
}

async function saveUser(
  database: DatabaseHandle,
  user: { id: string; email: string; display_name: string },
): Promise<void> {
  await createUnitOfWork(database).run(async (trx) => {
    const existing = await trx
      .selectFrom('users')
      .select('id')
      .where('id', '=', user.id)
      .forUpdate()
      .executeTakeFirst();
    if (existing === undefined) {
      await trx
        .insertInto('users')
        .values({ ...user, role: 'manager', session_version: 1, created_at: NOW })
        .execute();
    } else {
      await trx
        .updateTable('users')
        .set({ email: user.email, display_name: user.display_name })
        .where('id', '=', user.id)
        .execute();
    }
  });
}

describeOnBothDialects('database semantics', (handle) => {
  it('AC-004.1: names and emails are accent-sensitive and case-insensitive in search', async () => {
    const { db, dialect } = handle();
    const team = await insertTeam(db);
    await insertEmployee(db, team, 'Inês Ferreira', 'jose@example.com');
    await insertEmployee(db, team, 'Ines Costa', 'josé@example.com');

    const search = async (term: string) =>
      (
        await db
          .selectFrom('employees')
          .select('name')
          .where(containsInsensitive(dialect, 'name', term))
          .orderBy('name')
          .execute()
      ).map((row) => row.name);
    expect(await search('inês')).toEqual(['Inês Ferreira']);
    expect(await search('INES')).toEqual(['Ines Costa']);
  });

  it('control: the collation choice is what makes the difference (MySQL)', async () => {
    const { db, dialect } = handle();
    if (dialect !== 'mysql') {
      return;
    }
    const result = await sql<{ ai: number; as: number }>`SELECT
      'jose@x' = 'josé@x' COLLATE utf8mb4_0900_ai_ci AS ai,
      'jose@x' = 'josé@x' COLLATE utf8mb4_0900_as_ci AS \`as\``.execute(db);
    expect({ ai: Number(result.rows[0]?.ai), as: Number(result.rows[0]?.as) }).toEqual({ ai: 1, as: 0 });
  });

  it('control: MySQL silently ignores an inline column REFERENCES (why FKs are table-level)', async () => {
    const { db, dialect } = handle();
    if (dialect !== 'mysql') {
      return;
    }
    await sql`DROP TABLE IF EXISTS probe_inline_fk`.execute(db);
    await sql`CREATE TABLE probe_inline_fk (team_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin REFERENCES teams (id))`.execute(
      db,
    );
    try {
      const fks = await sql<{ n: unknown }>`SELECT COUNT(*) AS n FROM information_schema.key_column_usage
        WHERE table_schema = DATABASE() AND table_name = 'probe_inline_fk' AND referenced_table_name IS NOT NULL`.execute(
        db,
      );
      expect(Number(fks.rows[0]?.n)).toBe(0);
      await expect(sql`INSERT INTO probe_inline_fk VALUES ('not-a-team')`.execute(db)).resolves.toBeDefined();
    } finally {
      await sql`DROP TABLE probe_inline_fk`.execute(db);
    }
  });

  it('AC-005.2: search matches %, _ and quotes literally', async () => {
    const { db, dialect } = handle();
    const team = await insertTeam(db);
    for (const [name, email] of [
      ['100% Done', 'a@x.example'],
      ['under_score', 'b@x.example'],
      ["O'Brien", 'c@x.example'],
      ['Plain Name', 'd@x.example'],
    ] as const) {
      await insertEmployee(db, team, name, email);
    }
    const search = async (term: string) =>
      (
        await db
          .selectFrom('employees')
          .select('name')
          .where(containsInsensitive(dialect, 'name', term))
          .execute()
      ).map((row) => row.name);
    expect(await search('%')).toEqual(['100% Done']);
    expect(await search('_')).toEqual(['under_score']);
    expect(await search("'")).toEqual(["O'Brien"]);
    expect(await search("' OR '1'='1")).toEqual([]);
  });

  it('AC-005.2 / SPEC-007: backslash and the escape character itself match literally', async () => {
    const { db, helpers } = handle();
    const team = await insertTeam(db);
    await insertEmployee(db, team, 'C:\\temp\\x', 'bs@x.example');
    await insertEmployee(db, team, 'Wow! Great', 'bang@x.example');
    await insertEmployee(db, team, 'Plain', 'plain@x.example');
    const search = async (term: string) =>
      (
        await db
          .selectFrom('employees')
          .select('name')
          .where(helpers.containsInsensitive('name', term))
          .execute()
      ).map((row) => row.name);
    expect(await search('\\')).toEqual(['C:\\temp\\x']);
    expect(await search('!')).toEqual(['Wow! Great']);
    expect(await search('\\t')).toEqual(['C:\\temp\\x']);
  });

  it('AC-004.3: foreign keys and CHECK constraints are enforced', async () => {
    const { db } = handle();
    await expectDbError(insertEmployee(db, newId(), 'Ghost', 'ghost@example.com'), 'foreign_key_violation');

    const team = await insertTeam(db);
    const employee = await insertEmployee(db, team, 'Real Person', 'real@example.com');
    await db.insertInto('cycles').values({ id: '2026', status: 'open', created_at: NOW }).execute();
    const allocation = (amount: string) =>
      db
        .insertInto('allocations')
        .values({
          id: newId(),
          employee_id: employee,
          team_id: team,
          cycle_id: '2026',
          amount,
          justification: 'x',
          status: 'pending',
          version: 1,
          created_by: newId(),
          created_at: NOW,
          updated_by: newId(),
          updated_at: NOW,
          approved_by: null,
          approved_at: null,
        })
        .execute();
    await expectDbError(allocation('-1.00'), 'check_violation');
    await expect(allocation('100.00')).resolves.toBeDefined();
  });

  it('AC-005.2: insert-or-update by id works, and a collision on another unique key fails loudly', async () => {
    const { db } = handle();
    const id = newId();
    await saveUser(handle(), { id, email: 'maya@example.com', display_name: 'Maya' });
    await saveUser(handle(), { id, email: 'maya@example.com', display_name: 'Maya Chen' });
    expect(
      await db.selectFrom('users').select('display_name').where('id', '=', id).executeTakeFirst(),
    ).toEqual({
      display_name: 'Maya Chen',
    });

    await expectDbError(
      saveUser(handle(), { id: newId(), email: 'maya@example.com', display_name: 'Impostor' }),
      'unique_violation',
    );
    const rows = await db.selectFrom('users').select(['id', 'display_name']).execute();
    expect(rows).toEqual([{ id, display_name: 'Maya Chen' }]);
  });

  it('AC-005.2: timestamps round-trip as the same UTC instant on a non-UTC host, and are stored as UTC', async () => {
    const { db, dialect } = handle();
    expect(process.env.TZ).toBe('Europe/Berlin');
    expect(new Date('2026-12-01T09:00:00Z').getTimezoneOffset()).toBe(-60);

    const id = newId();
    await db
      .insertInto('users')
      .values({
        id,
        email: 'tz@example.com',
        display_name: 'TZ',
        role: 'people',
        session_version: 1,
        created_at: NOW,
      })
      .execute();
    const row = await db
      .selectFrom('users')
      .select('created_at')
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
    expect(row.created_at.toISOString()).toBe('2026-12-01T09:00:00.123Z');

    const stored =
      dialect === 'postgres'
        ? await sql<{
            v: string;
          }>`SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.MS') AS v FROM users WHERE id = ${id}`.execute(
            db,
          )
        : await sql<{
            v: string;
          }>`SELECT DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s.%f') AS v FROM users WHERE id = ${id}`.execute(
            db,
          );
    expect(stored.rows[0]?.v.slice(0, 23)).toBe('2026-12-01 09:00:00.123');
  });

  it('returns DECIMAL values as exact strings from both drivers (C1 root cause)', async () => {
    const { db } = handle();
    const team = await insertTeam(db);
    await db.insertInto('cycles').values({ id: '2026', status: 'open', created_at: NOW }).execute();
    await db
      .insertInto('team_budgets')
      .values({ team_id: team, cycle_id: '2026', budget: '30000.50' })
      .execute();
    const row = await db.selectFrom('team_budgets').select('budget').executeTakeFirstOrThrow();
    expect(row.budget).toBe('30000.50');
  });
});

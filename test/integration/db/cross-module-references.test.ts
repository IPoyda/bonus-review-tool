import { sql } from 'kysely';
import { expect, it } from 'vitest';

import { classifyDbError, violatedConstraint } from '../../../src/db/errors.js';
import { seed } from '../../../src/db/seeds/seed.js';
import { createUnitOfWork } from '../../../src/db/unit-of-work.js';
import { newId } from '../../../src/shared/ids.js';
import { describeOnBothDialects } from '../../helpers/databases.js';
import { SEED_IDS } from '../../helpers/seed-ids.js';

const E = SEED_IDS.employees;
const T = SEED_IDS.teams;
const U = SEED_IDS.users;
const NOW = new Date('2026-12-02T10:00:00.000Z');

async function rejection(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error, 'expected the database to reject the statement').toBeDefined();
  return { kind: classifyDbError(error), constraint: violatedConstraint(error) };
}

const pendingAllocation = (employeeId: string, teamId: string) => ({
  id: newId(),
  employee_id: employeeId,
  team_id: teamId,
  cycle_id: '2026',
  amount: '100.00',
  justification: 'x',
  status: 'pending' as const,
  version: 1,
  created_by: U.maya,
  created_at: NOW,
  updated_by: U.maya,
  updated_at: NOW,
  approved_by: null,
  approved_at: null,
});

const fkViolation = (constraint: string) => ({ kind: 'foreign_key_violation', constraint });

describeOnBothDialects('cross-module references (AC-004.6)', (handle) => {
  const count = async (table: 'allocations' | 'team_budgets' | 'employees' | 'teams') =>
    Number(
      (
        await handle()
          .db.selectFrom(table)
          .select(sql<string | number>`COUNT(*)`.as('n'))
          .executeTakeFirstOrThrow()
      ).n,
    );

  it('AC-004.6 / ADR-0001: a bonus or budget for an unknown employee or team is rejected', async () => {
    const { db } = handle();
    await seed(handle());
    const before = { allocations: await count('allocations'), budgets: await count('team_budgets') };

    expect(
      await rejection(db.insertInto('allocations').values(pendingAllocation(newId(), T.payments)).execute()),
    ).toEqual(fkViolation('fk_allocations_employee'));
    expect(
      await rejection(db.insertInto('allocations').values(pendingAllocation(E.ben, newId())).execute()),
    ).toEqual(fkViolation('fk_allocations_team'));
    expect(
      await rejection(
        db
          .insertInto('team_budgets')
          .values({ team_id: newId(), cycle_id: '2026', budget: '1.00' })
          .execute(),
      ),
    ).toEqual(fkViolation('fk_team_budgets_team'));

    expect({ allocations: await count('allocations'), budgets: await count('team_budgets') }).toEqual(before);
  });

  it('AC-004.6 / ADR-0001: an employee or team that a bonus or budget refers to cannot be deleted', async () => {
    const { db } = handle();
    await seed(handle());

    expect(await rejection(db.deleteFrom('employees').where('id', '=', E.aisha).execute())).toEqual(
      fkViolation('fk_allocations_employee'),
    );

    const budgeted = newId();
    await db
      .insertInto('teams')
      .values({ id: budgeted, name: 'Budgeted', manager_user_id: U.maya, created_at: NOW })
      .execute();
    await db
      .insertInto('team_budgets')
      .values({ team_id: budgeted, cycle_id: '2026', budget: '5.00' })
      .execute();
    expect(await rejection(db.deleteFrom('teams').where('id', '=', budgeted).execute())).toEqual(
      fkViolation('fk_team_budgets_team'),
    );

    const former = newId();
    await db
      .insertInto('teams')
      .values({ id: former, name: 'Former', manager_user_id: U.maya, created_at: NOW })
      .execute();
    await db.insertInto('allocations').values(pendingAllocation(E.ben, former)).execute();
    expect(await rejection(db.deleteFrom('teams').where('id', '=', former).execute())).toEqual(
      fkViolation('fk_allocations_team'),
    );

    expect(await db.selectFrom('employees').select('id').where('id', '=', E.aisha).execute()).toHaveLength(1);
    expect(
      (await db.selectFrom('teams').select('id').where('id', 'in', [budgeted, former]).execute()).length,
    ).toBe(2);

    const employees = await count('employees');
    await db.deleteFrom('employees').where('id', '=', E.dev).execute();
    expect(await count('employees')).toBe(employees - 1);
  });

  it('AC-004.6 / port map: an open bonus write blocks an update of its employee row on MySQL only', async () => {
    const { db, dialect } = handle();
    await seed(handle());
    let inserted = (): void => undefined;
    const insertedSignal = new Promise<void>((resolve) => {
      inserted = resolve;
    });
    let release = (): void => undefined;
    const releaseSignal = new Promise<void>((resolve) => {
      release = resolve;
    });
    const writer = createUnitOfWork(handle()).run(async (trx) => {
      await trx.insertInto('allocations').values(pendingAllocation(E.ben, T.payments)).execute();
      inserted();
      await releaseSignal;
    });
    await insertedSignal;

    const outcome = await db.connection().execute(async (conn) => {
      if (dialect === 'mysql') {
        await sql`SET SESSION innodb_lock_wait_timeout = 1`.execute(conn);
      } else {
        await sql`SET lock_timeout = '1s'`.execute(conn);
      }
      try {
        await conn.updateTable('employees').set({ title: 'Engineer II' }).where('id', '=', E.ben).execute();
        return 'updated';
      } catch (error) {
        return classifyDbError(error);
      } finally {
        if (dialect === 'mysql') {
          await sql`SET SESSION innodb_lock_wait_timeout = DEFAULT`.execute(conn);
        } else {
          await sql`RESET lock_timeout`.execute(conn);
        }
      }
    });
    release();
    await writer;

    expect(outcome).toBe(dialect === 'mysql' ? 'lock_timeout' : 'updated');
  });
});

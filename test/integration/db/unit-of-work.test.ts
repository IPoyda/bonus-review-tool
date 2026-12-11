import { expect, it } from 'vitest';

import { classifyDbError } from '../../../src/db/errors.js';
import { createUnitOfWork } from '../../../src/db/unit-of-work.js';
import { newId } from '../../../src/shared/ids.js';
import { describeOnBothDialects } from '../../helpers/databases.js';

const NOW = new Date('2026-12-01T09:00:00.000Z');
const sleep = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

function signal() {
  let fire = (): void => undefined;
  const fired = new Promise<void>((resolve) => {
    fire = resolve;
  });
  return { fire, fired };
}

describeOnBothDialects('unit of work', (handle) => {
  const seedBudget = async (budget = '1000.00') => {
    const team = newId();
    await handle()
      .db.insertInto('teams')
      .values({ id: team, name: 'Team', manager_user_id: newId(), created_at: NOW })
      .execute();
    await handle().db.insertInto('cycles').values({ id: '2026', status: 'open', created_at: NOW }).execute();
    await handle()
      .db.insertInto('team_budgets')
      .values({ team_id: team, cycle_id: '2026', budget })
      .execute();
    return team;
  };

  it('AC-005.3: rolls back every write when the callback throws', async () => {
    const uow = createUnitOfWork(handle());
    await expect(
      uow.run(async (trx) => {
        await trx.insertInto('cycles').values({ id: '2026', status: 'open', created_at: NOW }).execute();
        await trx.insertInto('cycles').values({ id: '2027', status: 'open', created_at: NOW }).execute();
        throw new Error('business rule failed');
      }),
    ).rejects.toThrow('business rule failed');
    expect(await handle().db.selectFrom('cycles').selectAll().execute()).toEqual([]);
  });

  it('AC-005.3: a row locked FOR UPDATE blocks a second transaction until the first commits', async () => {
    const team = await seedBudget();
    const uow = createUnitOfWork(handle());
    const events: string[] = [];
    const firstHasLock = signal();
    const secondStarted = signal();

    const first = uow.run(async (trx) => {
      await trx
        .selectFrom('team_budgets')
        .select('budget')
        .where('team_id', '=', team)
        .forUpdate()
        .executeTakeFirstOrThrow();
      events.push('first locked');
      firstHasLock.fire();
      await secondStarted.fired;
      await sleep(300);
      await trx.updateTable('team_budgets').set({ budget: '900.00' }).where('team_id', '=', team).execute();
      events.push('first commits');
    });

    await firstHasLock.fired;
    const started = Date.now();
    const second = uow.run(async (trx) => {
      secondStarted.fire();
      const row = await trx
        .selectFrom('team_budgets')
        .select('budget')
        .where('team_id', '=', team)
        .forUpdate()
        .executeTakeFirstOrThrow();
      events.push(`second locked (sees ${row.budget})`);
      return Date.now() - started;
    });

    const [, waitedMs] = await Promise.all([first, second]);
    expect(events).toEqual(['first locked', 'first commits', 'second locked (sees 900.00)']);
    expect(waitedMs).toBeGreaterThanOrEqual(250);
  });

  it('READ COMMITTED: a read before the lock does not freeze the snapshot (review 2, finding 3)', async () => {
    const team = await seedBudget('1000.00');
    const uow = createUnitOfWork(handle());
    const plainReadDone = signal();
    const otherCommitted = signal();

    const reader = uow.run(async (trx) => {
      const before = await trx
        .selectFrom('team_budgets')
        .select('budget')
        .where('team_id', '=', team)
        .executeTakeFirstOrThrow();
      plainReadDone.fire();
      await otherCommitted.fired;
      const locked = await trx
        .selectFrom('team_budgets')
        .select('budget')
        .where('team_id', '=', team)
        .forUpdate()
        .executeTakeFirstOrThrow();
      const reread = await trx
        .selectFrom('team_budgets')
        .select('budget')
        .where('team_id', '=', team)
        .executeTakeFirstOrThrow();
      return { before: before.budget, locked: locked.budget, reread: reread.budget };
    });

    await plainReadDone.fired;
    await handle()
      .db.updateTable('team_budgets')
      .set({ budget: '500.00' })
      .where('team_id', '=', team)
      .execute();
    otherCommitted.fire();

    expect(await reader).toEqual({ before: '1000.00', locked: '500.00', reread: '500.00' });
  });

  it('READ COMMITTED: concurrent "lock missing row, then insert" ends in a unique violation, not a deadlock', async () => {
    const uow = createUnitOfWork(handle());
    const id = newId();
    const bothLooked = { count: 0, ready: signal() };
    const create = (name: string) =>
      uow.run(async (trx) => {
        await trx
          .selectFrom('users')
          .select('id')
          .where('email', '=', 'same@example.com')
          .forUpdate()
          .executeTakeFirst();
        bothLooked.count += 1;
        if (bothLooked.count === 2) {
          bothLooked.ready.fire();
        }
        await bothLooked.ready.fired;
        await trx
          .insertInto('users')
          .values({
            id: name === 'a' ? id : newId(),
            email: 'same@example.com',
            display_name: name,
            role: 'manager',
            session_version: 1,
            created_at: NOW,
          })
          .execute();
        return name;
      });

    const results = await Promise.allSettled([create('a'), create('b')]);
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(rejected.map((r) => classifyDbError(r.reason))).toEqual(['unique_violation']);
  });
});

import { sql } from 'kysely';
import request from 'supertest';
import { expect, it } from 'vitest';

import { resetDatabase } from '../../helpers/databases.js';
import { seed } from '../../../src/db/seeds/seed.js';
import { describeApiOnBothDialects, ORIGIN, type ApiContext } from '../../helpers/api.js';
import { SEED_IDS } from '../../helpers/seed-ids.js';

const E = SEED_IDS.employees;
const U = SEED_IDS.users;

interface AllocationBody {
  id: string;
  status: string;
  version: number;
  amount: number;
  justification: string;
}

const save = (ctx: ApiContext, cookie: string, employeeId: string, body: unknown) =>
  request(ctx.app)
    .put(`/api/employees/${employeeId}/allocation`)
    .set('Origin', ORIGIN)
    .set('Cookie', cookie)
    .send(body as object);

const approve = (ctx: ApiContext, cookie: string, allocationId: string, body: unknown) =>
  request(ctx.app)
    .post(`/api/allocations/${allocationId}/approve`)
    .set('Origin', ORIGIN)
    .set('Cookie', cookie)
    .send(body as object);

async function counts(ctx: ApiContext) {
  const one = async (table: 'allocations' | 'allocation_history') =>
    Number(
      (
        await ctx.db.db
          .selectFrom(table)
          .select(sql<string | number>`COUNT(*)`.as('n'))
          .executeTakeFirstOrThrow()
      ).n,
    );
  return { allocations: await one('allocations'), history: await one('allocation_history') };
}

const allocationOf = async (ctx: ApiContext, employeeId: string) =>
  ctx.db.db
    .selectFrom('allocations')
    .selectAll()
    .where('employee_id', '=', employeeId)
    .where('cycle_id', '=', '2026')
    .executeTakeFirst();

describeApiOnBothDialects('save allocation (SPEC-008)', (ctx) => {
  it('AC-008.1 / BR3 / C3: rejects malformed amounts with VALIDATION_FAILED and stores nothing', async () => {
    const cookie = await ctx().login('maya');
    const before = await counts(ctx());
    for (const amount of [-1, '-1', 'NaN', 'abc', '1e3', 1.005, '1.005', null, true]) {
      const res = await save(ctx(), cookie, E.ben, { amount, justification: 'x' });
      expect(res.status, JSON.stringify(amount)).toBe(400);
      expect(res.body).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
    }
    for (const justification of ['', '   ', 'x'.repeat(501)]) {
      expect((await save(ctx(), cookie, E.ben, { amount: 1, justification })).status).toBe(400);
    }
    expect(await counts(ctx())).toEqual(before);
  });

  it('AC-008.1: stores 0.29 and 1.13 exactly (no float rounding)', async () => {
    const cookie = await ctx().login('maya');
    expect((await save(ctx(), cookie, E.ben, { amount: 0.29, justification: 'small' })).status).toBe(200);
    expect((await allocationOf(ctx(), E.ben))?.amount).toBe('0.29');
    expect((await save(ctx(), cookie, E.dev, { amount: '1.13', justification: 'small' })).status).toBe(200);
    expect((await allocationOf(ctx(), E.dev))?.amount).toBe('1.13');
  });

  it('AC-008.2 / C1: Payments has 6,000 left; 12,000 for Ben is rejected, exactly 6,000 is accepted', async () => {
    const cookie = await ctx().login('maya');
    const over = await save(ctx(), cookie, E.ben, { amount: 12000, justification: 'Owned refunds' });
    expect(over.status).toBe(422);
    expect(over.body).toMatchObject({ error: { code: 'TEAM_BUDGET_EXCEEDED' } });
    const exact = await save(ctx(), cookie, E.ben, { amount: 6000, justification: 'Owned refunds' });
    expect(exact.status).toBe(200);
    expect(exact.body).toMatchObject({
      amount: 6000,
      status: 'pending',
      version: 1,
      employeeId: E.ben,
      cycleId: '2026',
    });
  });

  it('BR1: one cent over 15% of salary is rejected; exactly 15% is accepted (Dev: 70,000 → 10,500)', async () => {
    const cookie = await ctx().login('maya');
    await ctx().db.db.updateTable('team_budgets').set({ budget: '100000.00' }).execute();
    const over = await save(ctx(), cookie, E.dev, { amount: '10500.01', justification: 'x' });
    expect(over.status).toBe(422);
    expect(over.body).toMatchObject({ error: { code: 'BONUS_EXCEEDS_SALARY_CAP' } });
    expect((await save(ctx(), cookie, E.dev, { amount: 10500, justification: 'x' })).status).toBe(200);
  });

  it('AC-008.3 / C2: concurrent saves never exceed the budget (20 rounds)', async () => {
    for (let round = 0; round < 20; round += 1) {
      await resetDatabase(ctx().db);
      await seed(ctx().db);
      const cookie = await ctx().login('maya');
      const results = await Promise.all([
        save(ctx(), cookie, E.ben, { amount: 4000, justification: 'parallel' }),
        save(ctx(), cookie, E.dev, { amount: 4000, justification: 'parallel' }),
      ]);
      expect(results.map((r) => r.status).sort(), `round ${String(round)}`).toEqual([200, 422]);
      const total = await ctx()
        .db.db.selectFrom('allocations')
        .select(sql<string>`SUM(amount)`.as('total'))
        .where('team_id', '=', SEED_IDS.teams.payments)
        .where('cycle_id', '=', '2026')
        .executeTakeFirstOrThrow();
      expect(Number(total.total)).toBeLessThanOrEqual(30000);
    }
  });

  it('AC-008.4 / BR4 / D2: other teams are 404, the People team is 403, no session is 401; nothing is stored', async () => {
    const before = await counts(ctx());
    const maya = await ctx().login('maya');
    expect((await save(ctx(), maya, E.elena, { amount: 1, justification: 'x' })).status).toBe(404);
    expect(
      (await save(ctx(), maya, '0190a000-0003-7000-8000-000000000099', { amount: 1, justification: 'x' }))
        .status,
    ).toBe(404);
    expect((await save(ctx(), maya, 'not-a-uuid', { amount: 1, justification: 'x' })).status).toBe(404);
    const people = await save(ctx(), await ctx().login('priya'), E.ben, { amount: 1, justification: 'x' });
    expect(people.status).toBe(403);
    const anonymous = await request(ctx().app)
      .put(`/api/employees/${E.ben}/allocation`)
      .set('Origin', ORIGIN)
      .set('X-Role', 'manager')
      .set('X-User-Email', 'maya.chen@example.com')
      .send({ amount: 1, justification: 'x' });
    expect(anonymous.status).toBe(401);
    expect(await counts(ctx())).toEqual(before);
  });

  it('AC-008.5 / D1 / E1: identical re-save keeps approval; a real change re-opens it and is audited', async () => {
    const cookie = await ctx().login('maya');
    const aisha = await allocationOf(ctx(), E.aisha);
    expect(aisha).toMatchObject({ status: 'approved', version: 2 });
    const historyBefore = (await counts(ctx())).history;

    const same = await save(ctx(), cookie, E.aisha, { amount: 12000, justification: aisha?.justification });
    expect(same.status).toBe(200);
    expect(same.body).toMatchObject({ status: 'approved', version: 2 });
    expect((await counts(ctx())).history).toBe(historyBefore);

    const changed = await save(ctx(), cookie, E.aisha, {
      amount: 11000,
      justification: 'Revised',
      expectedVersion: 2,
    });
    expect(changed.status).toBe(200);
    expect(changed.body).toMatchObject({ status: 'pending', version: 3, amount: 11000 });
    const history = await ctx()
      .db.db.selectFrom('allocation_history')
      .selectAll()
      .where('allocation_id', '=', aisha?.id ?? '')
      .execute();
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      action: 'updated',
      old_amount: '12000.00',
      new_amount: '11000.00',
      old_status: 'approved',
      new_status: 'pending',
      new_justification: 'Revised',
      actor_user_id: U.maya,
    });

    const created = await save(ctx(), cookie, E.ben, { amount: 100, justification: 'New' });
    const createdHistory = await ctx()
      .db.db.selectFrom('allocation_history')
      .selectAll()
      .where('allocation_id', '=', (created.body as AllocationBody).id)
      .execute();
    expect(createdHistory).toMatchObject([
      { action: 'created', old_amount: null, new_amount: '100.00', new_status: 'pending' },
    ]);
  });

  it('rejects a stale expectedVersion with 409 VERSION_CONFLICT', async () => {
    const res = await save(ctx(), await ctx().login('maya'), E.carla, {
      amount: 100,
      justification: 'x',
      expectedVersion: 7,
    });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: { code: 'VERSION_CONFLICT' } });
  });

  it('rejects saves when no cycle is open (409 CYCLE_CLOSED)', async () => {
    await ctx().db.db.updateTable('cycles').set({ status: 'closed' }).execute();
    const res = await save(ctx(), await ctx().login('maya'), E.ben, { amount: 100, justification: 'x' });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: { code: 'CYCLE_CLOSED' } });
  });
});

describeApiOnBothDialects('approve allocation (SPEC-009)', (ctx) => {
  const carla = async () => {
    const row = await allocationOf(ctx(), E.carla);
    if (row === undefined) {
      throw new Error('seeded allocation for Carla is missing');
    }
    return row;
  };

  it('AC-009.1 / BR5: a manager cannot approve, spoofed headers get 401, ?key= does nothing', async () => {
    const allocation = await carla();
    const manager = await approve(ctx(), await ctx().login('maya'), allocation.id, { expectedVersion: 1 });
    expect(manager.status).toBe(403);
    const spoofed = await request(ctx().app)
      .post(`/api/allocations/${allocation.id}/approve?key=letmein`)
      .set('Origin', ORIGIN)
      .set('X-Role', 'people')
      .send({ expectedVersion: 1 });
    expect(spoofed.status).toBe(401);
    expect((await carla()).status).toBe('pending');
  });

  it('AC-009.2 / D6: approving a version the reviewer did not see is a 409 and changes nothing', async () => {
    const allocation = await carla();
    expect(
      (await save(ctx(), await ctx().login('maya'), E.carla, { amount: 13000, justification: 'More' }))
        .status,
    ).toBe(200);
    const res = await approve(ctx(), await ctx().login('priya'), allocation.id, { expectedVersion: 1 });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: { code: 'VERSION_CONFLICT' } });
    expect(await carla()).toMatchObject({ status: 'pending', version: 2 });
  });

  it('AC-009.3 / C5 / S2: approving twice is 409; unknown ids and injection paths are 404', async () => {
    const allocation = await carla();
    const priya = await ctx().login('priya');
    const first = await approve(ctx(), priya, allocation.id, { expectedVersion: 1 });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ status: 'approved', version: 2 });
    const second = await approve(ctx(), priya, allocation.id, { expectedVersion: 2 });
    expect(second.status).toBe(409);
    expect(second.body).toMatchObject({ error: { code: 'ALREADY_APPROVED' } });

    const approvedBefore = await ctx()
      .db.db.selectFrom('allocations')
      .select('id')
      .where('status', '=', 'approved')
      .execute();
    for (const id of ['0190a000-0004-7000-8000-000000000099', encodeURIComponent('1 OR 1=1'), 'abc']) {
      expect((await approve(ctx(), priya, id, { expectedVersion: 1 })).status).toBe(404);
    }
    expect(
      await ctx().db.db.selectFrom('allocations').select('id').where('status', '=', 'approved').execute(),
    ).toEqual(approvedBefore);
  });

  it('S5: the GET approval link of the prototype no longer exists', async () => {
    const allocation = await carla();
    const res = await request(ctx().app)
      .get(`/api/allocations/${allocation.id}/approve?key=letmein`)
      .set('Cookie', await ctx().login('priya'));
    expect(res.status).toBe(404);
    expect((await carla()).status).toBe('pending');
  });

  it('AC-009.4 / D3: approval re-checks the budget when it was lowered after submission', async () => {
    await ctx()
      .db.db.updateTable('team_budgets')
      .set({ budget: '20000.00' })
      .where('team_id', '=', SEED_IDS.teams.payments)
      .where('cycle_id', '=', '2026')
      .execute();
    const res = await approve(ctx(), await ctx().login('priya'), (await carla()).id, { expectedVersion: 1 });
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ error: { code: 'TEAM_BUDGET_EXCEEDED' } });
    expect((await carla()).status).toBe('pending');
  });

  it('validates the request body', async () => {
    const priya = await ctx().login('priya');
    for (const body of [{}, { expectedVersion: 0 }, { expectedVersion: '1' }, { expectedVersion: 1.5 }]) {
      expect((await approve(ctx(), priya, (await carla()).id, body)).status, JSON.stringify(body)).toBe(400);
    }
  });

  it('AC-009.5: a successful approval writes exactly one history row', async () => {
    const allocation = await carla();
    const res = await approve(ctx(), await ctx().login('priya'), allocation.id, { expectedVersion: 1 });
    expect(res.status).toBe(200);
    const history = await ctx()
      .db.db.selectFrom('allocation_history')
      .selectAll()
      .where('allocation_id', '=', allocation.id)
      .execute();
    expect(history).toMatchObject([
      { action: 'approved', old_status: 'pending', new_status: 'approved', actor_user_id: U.priya },
    ]);
  });
});

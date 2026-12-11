import request from 'supertest';
import { expect, it } from 'vitest';

import { describeApiOnBothDialects, ORIGIN, type ApiContext } from '../../helpers/api.js';
import { SEED_IDS } from '../../helpers/seed-ids.js';

interface Row {
  employeeId: string;
  name: string;
  teamName: string;
  baseSalary: number;
  maxBonus: number;
  allocation: { id: string; amount: number; status: string; version: number } | null;
  previousBonus: { cycleId: string; amount: number } | null;
}
interface Sheet {
  cycle: { id: string; status: string };
  previousCycleId: string | null;
  teams: {
    teamId: string;
    teamName: string;
    budget: number;
    approved: number;
    pending: number;
    remaining: number;
  }[];
  rows: Row[];
}

const sheet = async (ctx: ApiContext, cookie: string, search?: string) => {
  const res = await request(ctx.app)
    .get('/api/review-sheet')
    .query(search === undefined ? {} : { search })
    .set('Cookie', cookie);
  return { res, body: res.body as Sheet };
};

describeApiOnBothDialects('review sheet and history (SPEC-010)', (ctx) => {
  it('AC-010.1 / BR4 / BR6: managers see only their team; People see everyone; anonymous is 401', async () => {
    expect((await request(ctx().app).get('/api/review-sheet')).status).toBe(401);
    const maya = await sheet(ctx(), await ctx().login('maya'));
    expect(maya.res.status).toBe(200);
    expect(new Set(maya.body.rows.map((r) => r.teamName))).toEqual(new Set(['Payments']));
    expect(maya.body.rows).toHaveLength(4);
    expect(maya.body.teams.map((t) => t.teamName)).toEqual(['Payments']);
    const people = await sheet(ctx(), await ctx().login('priya'));
    expect(people.body.rows).toHaveLength(10);
    expect(people.body.teams.map((t) => t.teamName)).toEqual(['Data', 'Growth', 'Payments']);
    expect(people.body.cycle).toEqual({ id: '2026', status: 'open' });
    expect(people.body.previousCycleId).toBe('2025');
  });

  it('AC-010.2: budget figures match the seed exactly (Payments: 30,000 / 12,000 / 12,000 / 6,000)', async () => {
    const { body } = await sheet(ctx(), await ctx().login('priya'));
    expect(body.teams.find((t) => t.teamName === 'Payments')).toEqual({
      teamId: SEED_IDS.teams.payments,
      teamName: 'Payments',
      budget: 30000,
      approved: 12000,
      pending: 12000,
      remaining: 6000,
    });
    expect(body.teams.find((t) => t.teamName === 'Growth')).toMatchObject({
      budget: 40000,
      approved: 0,
      pending: 9000,
      remaining: 31000,
    });
    expect(body.teams.find((t) => t.teamName === 'Data')).toMatchObject({
      budget: 25000,
      approved: 15000,
      pending: 0,
      remaining: 10000,
    });
    const ben = body.rows.find((r) => r.name === 'Ben Walsh');
    expect(ben).toMatchObject({ baseSalary: 82000, maxBonus: 12300, allocation: null });
  });

  it('AC-010.3 / E5: last year shows approved 2025 bonuses only', async () => {
    const { body } = await sheet(ctx(), await ctx().login('priya'));
    const previous = Object.fromEntries(body.rows.map((r) => [r.name, r.previousBonus]));
    expect(previous['Aisha Rahman']).toEqual({ cycleId: '2025', amount: 10000 });
    expect(previous['Ben Walsh']).toEqual({ cycleId: '2025', amount: 6000 });
    expect(previous['Jonas Weber']).toEqual({ cycleId: '2025', amount: 12000 });
    expect(previous['Ines Silva']).toBeNull();
    expect(previous['Dev Patel']).toBeNull();
  });

  it('AC-010.4 / E1: create, update and approve appear in order; other teams cannot read it', async () => {
    const maya = await ctx().login('maya');
    const priya = await ctx().login('priya');
    const put = (amount: number, justification: string) =>
      request(ctx().app)
        .put(`/api/employees/${SEED_IDS.employees.ben}/allocation`)
        .set('Origin', ORIGIN)
        .set('Cookie', maya)
        .send({ amount, justification });
    const created = (await put(1000, 'First')).body as { id: string };
    await put(1500, 'Second');
    await request(ctx().app)
      .post(`/api/allocations/${created.id}/approve`)
      .set('Origin', ORIGIN)
      .set('Cookie', priya)
      .send({ expectedVersion: 2 });

    const res = await request(ctx().app).get(`/api/allocations/${created.id}/history`).set('Cookie', maya);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toMatchObject([
      {
        action: 'created',
        oldAmount: null,
        newAmount: 1000,
        newStatus: 'pending',
        actor: { id: SEED_IDS.users.maya, displayName: 'Maya Chen' },
      },
      {
        action: 'updated',
        oldAmount: 1000,
        newAmount: 1500,
        oldJustification: 'First',
        newJustification: 'Second',
      },
      {
        action: 'approved',
        oldStatus: 'pending',
        newStatus: 'approved',
        actor: { displayName: 'Priya Shah' },
      },
    ]);

    const elena = await ctx()
      .db.db.selectFrom('allocations')
      .select('id')
      .where('employee_id', '=', SEED_IDS.employees.elena)
      .executeTakeFirstOrThrow();
    expect(
      (await request(ctx().app).get(`/api/allocations/${elena.id}/history`).set('Cookie', maya)).status,
    ).toBe(404);
    expect(
      (
        await request(ctx().app)
          .get(`/api/allocations/${elena.id}/history`)
          .set('Cookie', await ctx().login('tom'))
      ).status,
    ).toBe(200);
    expect(
      (await request(ctx().app).get('/api/allocations/not-a-uuid/history').set('Cookie', priya)).status,
    ).toBe(404);
  });

  it('AC-010.5 / S2 / C7: search is literal and safe; responses are not cached', async () => {
    const priya = await ctx().login('priya');
    for (const term of ['%', "'", '&', "' OR '1'='1"]) {
      const { res, body } = await sheet(ctx(), priya, term);
      expect(res.status, term).toBe(200);
      expect(body.rows, term).toEqual([]);
      expect(body.teams).toHaveLength(3);
      expect(res.headers['cache-control']).toBe('no-store');
    }
    expect((await sheet(ctx(), priya, 'mendes')).body.rows.map((r) => r.name)).toEqual(['Carla Mendes']);
    expect((await sheet(ctx(), priya, 'x'.repeat(101))).res.status).toBe(400);
  });

  it('AC-010.5: a search with control characters is rejected the same way on both databases', async () => {
    const priya = await ctx().login('priya');
    for (const term of ['a\u0000b', 'a\nb', '\u007f']) {
      const { res } = await sheet(ctx(), priya, term);
      expect(res.status, JSON.stringify(term)).toBe(400);
      expect(res.body).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
    }
  });

  it('shows a closed cycle read-only when no cycle is open', async () => {
    await ctx().db.db.updateTable('cycles').set({ status: 'closed' }).where('id', '=', '2026').execute();
    const { res, body } = await sheet(ctx(), await ctx().login('priya'));
    expect(res.status).toBe(200);
    expect(body.cycle).toEqual({ id: '2026', status: 'closed' });
  });
});

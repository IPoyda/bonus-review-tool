import { sql } from 'kysely';
import request from 'supertest';
import { expect, it } from 'vitest';

import { describeApiOnBothDialects, ORIGIN, type ApiContext } from '../../helpers/api.js';
import { SEED_IDS } from '../../helpers/seed-ids.js';

const E = SEED_IDS.employees;
const U = SEED_IDS.users;

const path = (id: string) => encodeURIComponent(id);

const save = (ctx: ApiContext, cookie: string, employeeId: string) =>
  request(ctx.app)
    .put(`/api/employees/${path(employeeId)}/allocation`)
    .set('Origin', ORIGIN)
    .set('Cookie', cookie)
    .send({ amount: 1000, justification: 'AC-005.5' });

const approve = (ctx: ApiContext, cookie: string, allocationId: string, expectedVersion: number) =>
  request(ctx.app)
    .post(`/api/allocations/${path(allocationId)}/approve`)
    .set('Origin', ORIGIN)
    .set('Cookie', cookie)
    .send({ expectedVersion });

const history = (ctx: ApiContext, cookie: string, allocationId: string) =>
  request(ctx.app)
    .get(`/api/allocations/${path(allocationId)}/history`)
    .set('Cookie', cookie);

const devLogin = (ctx: ApiContext, userId: string) =>
  request(ctx.app).post('/api/auth/dev-login').set('Origin', ORIGIN).send({ userId });

const rowCounts = async (ctx: ApiContext) => {
  const count = async (table: 'allocations' | 'allocation_history') =>
    Number(
      (
        await ctx.db.db
          .selectFrom(table)
          .select(sql<string | number>`COUNT(*)`.as('n'))
          .executeTakeFirstOrThrow()
      ).n,
    );
  return { allocations: await count('allocations'), history: await count('allocation_history') };
};

const nonCanonicalForms = (id: string): [string, string][] => {
  const digits = id.replaceAll('-', '');
  return [
    ['in braces', `{${id}}`],
    ['without hyphens', digits],
    ['with a hyphen after every four digits', digits.replace(/(.{4})(?!$)/g, '$1-')],
    ['as a URN', `urn:uuid:${id}`],
    ['with surrounding spaces', ` ${id} `],
    ['with a trailing newline', `${id}\n`],
    ['truncated', id.slice(0, 35)],
    ['as plain text', 'not-a-uuid'],
  ];
};

describeApiOnBothDialects('IDs from requests (AC-005.5)', (ctx) => {
  it('AC-005.5 / ADR-0005: an upper-case employee ID saves for that employee', async () => {
    const maya = await ctx().login('maya');
    const res = await save(ctx(), maya, E.ben.toUpperCase());
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ employeeId: E.ben, amount: 1000 });
    const stored = await ctx()
      .db.db.selectFrom('allocations')
      .select('employee_id')
      .where('employee_id', '=', E.ben)
      .where('cycle_id', '=', '2026')
      .execute();
    expect(stored).toEqual([{ employee_id: E.ben }]);
  });

  it('AC-005.5 / ADR-0005: an upper-case allocation ID approves and shows that allocation', async () => {
    const saved = await save(ctx(), await ctx().login('maya'), E.ben);
    expect(saved.status).toBe(200);
    const { id, version } = saved.body as { id: string; version: number };
    expect(id).toBe(id.toLowerCase());

    const priya = await ctx().login('priya');
    const approved = await approve(ctx(), priya, id.toUpperCase(), version);
    expect(approved.status).toBe(200);
    expect(approved.body).toMatchObject({ id, status: 'approved' });

    const trail = await history(ctx(), priya, id.toUpperCase());
    expect(trail.status).toBe(200);
    expect((trail.body as { action: string }[]).map((entry) => entry.action).at(-1)).toBe('approved');
  });

  it('AC-005.5 / ADR-0005: an upper-case user ID logs in as that user', async () => {
    const res = await devLogin(ctx(), U.maya.toUpperCase());
    expect(res.status).toBe(204);
    const cookie = ((res.headers['set-cookie'] as unknown as string[])[0] ?? '').split(';')[0] ?? '';
    const me = await request(ctx().app).get('/api/me').set('Cookie', cookie);
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ id: U.maya });
  });

  it.each(nonCanonicalForms(E.ben))(
    'AC-005.5: an employee ID %s is unknown (404, never 500), and nothing is stored',
    async (_label, form) => {
      const before = await rowCounts(ctx());
      const res = await save(ctx(), await ctx().login('maya'), form);
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
      expect(await rowCounts(ctx())).toEqual(before);
    },
  );

  it('AC-005.5: an allocation ID in any other form is unknown to approve and history (404, never 500)', async () => {
    const saved = await save(ctx(), await ctx().login('maya'), E.ben);
    const { id, version } = saved.body as { id: string; version: number };
    const priya = await ctx().login('priya');
    const before = await rowCounts(ctx());
    for (const [label, form] of nonCanonicalForms(id)) {
      expect((await approve(ctx(), priya, form, version)).status, `approve ${label}`).toBe(404);
      expect((await history(ctx(), priya, form)).status, `history ${label}`).toBe(404);
    }
    expect(await rowCounts(ctx())).toEqual(before);
  });

  it('AC-005.5: a user ID in any other form gets 401 at login (never 500)', async () => {
    for (const [label, form] of nonCanonicalForms(U.maya)) {
      expect((await devLogin(ctx(), form)).status, label).toBe(401);
    }
  });
});

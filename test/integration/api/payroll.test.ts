import { sql } from 'kysely';
import request from 'supertest';
import { expect, it } from 'vitest';

import { newId } from '../../../src/shared/ids.js';
import { buildApp, describeApiOnBothDialects, ORIGIN, type ApiContext } from '../../helpers/api.js';
import { SEED_IDS } from '../../helpers/seed-ids.js';

const exportCsv = (ctx: ApiContext, cookie: string | undefined, body: object = {}, origin = ORIGIN) => {
  let req = request(ctx.app).post('/api/payroll/exports').set('Origin', origin);
  if (cookie !== undefined) {
    req = req.set('Cookie', cookie);
  }
  return req.send(body);
};

const exportLogCount = async (ctx: ApiContext) =>
  Number(
    (
      await ctx.db.db
        .selectFrom('export_log')
        .select(sql<string | number>`COUNT(*)`.as('n'))
        .executeTakeFirstOrThrow()
    ).n,
  );

const lines = (text: string) => text.split('\r\n').filter((line) => line !== '');

describeApiOnBothDialects('payroll export (SPEC-011)', (ctx) => {
  it('AC-011.1 / D4: the 2026 export holds exactly the approved bonuses, ordered by team then name', async () => {
    const res = await exportCsv(ctx(), await ctx().login('priya'));
    expect(res.status).toBe(200);
    const [header, ...rows] = lines(res.text);
    expect(header).toBe('employee_id,employee_name,employee_email,team,base_salary,bonus,approved_at');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatch(
      new RegExp(
        `^${SEED_IDS.employees.jonas},Jonas Weber,jonas.weber@example.com,Data,110000.00,15000.00,2026-12-03T10:00:00.000Z$`,
      ),
    );
    expect(rows[1]).toMatch(
      new RegExp(
        `^${SEED_IDS.employees.aisha},Aisha Rahman,aisha.rahman@example.com,Payments,95000.00,12000.00,`,
      ),
    );
    expect(res.text).not.toMatch(/Carla|Elena/);
  });

  it('AC-011.3: headers mark the file as a non-cacheable attachment', async () => {
    const res = await exportCsv(ctx(), await ctx().login('priya'));
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toBe('attachment; filename="bonus-payroll-2026.csv"');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('AC-011.3 / AC-011.4 / S5: anonymous, managers, ?key= and foreign origins are rejected and leave no audit row', async () => {
    const before = await exportLogCount(ctx());
    expect((await exportCsv(ctx(), undefined)).status).toBe(401);
    const keyOnly = await request(ctx().app)
      .post('/api/payroll/exports?key=letmein')
      .set('Origin', ORIGIN)
      .send({});
    expect(keyOnly.status).toBe(401);
    expect((await exportCsv(ctx(), await ctx().login('maya'))).status).toBe(403);
    expect((await exportCsv(ctx(), await ctx().login('priya'), {}, 'https://evil.example')).status).toBe(403);
    expect(await exportLogCount(ctx())).toBe(before);
  });

  it('AC-011.4 / E1: each successful export is audited with its row count and actor', async () => {
    const priya = await ctx().login('priya');
    await exportCsv(ctx(), priya);
    await exportCsv(ctx(), priya, { cycle: '2025' });
    const log = await ctx().db.db.selectFrom('export_log').selectAll().orderBy('exported_at').execute();
    expect(
      log.map((row) => ({ cycle: row.cycle_id, rows: row.row_count, actor: row.actor_user_id })),
    ).toEqual([
      { cycle: '2026', rows: 2, actor: SEED_IDS.users.priya },
      { cycle: '2025', rows: 7, actor: SEED_IDS.users.priya },
    ]);
  });

  it('exports another existing cycle, and answers 404 for unknown or malformed cycles', async () => {
    const priya = await ctx().login('priya');
    const last = await exportCsv(ctx(), priya, { cycle: '2025' });
    expect(last.status).toBe(200);
    expect(lines(last.text)).toHaveLength(8);
    for (const cycle of ['1999', '20x5', "2026' OR '1'='1"]) {
      expect((await exportCsv(ctx(), priya, { cycle })).status, cycle).toBe(404);
    }
  });

  it('S12: names that look like formulas or contain commas are neutralized and quoted', async () => {
    const db = ctx().db.db;
    const employee = newId();
    const now = new Date('2026-12-02T10:00:00.000Z');
    await db
      .insertInto('employees')
      .values({
        id: employee,
        name: '=HYPERLINK("http://evil","Click"), Jr',
        email: 'formula@example.com',
        title: null,
        team_id: SEED_IDS.teams.data,
        base_salary: '100000.00',
        rating: null,
        created_at: now,
      })
      .execute();
    await db
      .insertInto('allocations')
      .values({
        id: newId(),
        employee_id: employee,
        team_id: SEED_IDS.teams.data,
        cycle_id: '2026',
        amount: '100.00',
        justification: 'x',
        status: 'approved',
        version: 2,
        created_by: SEED_IDS.users.lena,
        created_at: now,
        updated_by: SEED_IDS.users.priya,
        updated_at: now,
        approved_by: SEED_IDS.users.priya,
        approved_at: now,
      })
      .execute();
    const res = await exportCsv(ctx(), await ctx().login('priya'));
    expect(res.text).toContain(`"'=HYPERLINK(""http://evil"",""Click""), Jr"`);
  });

  it('rate-limits exports per user (default 10 per minute)', async () => {
    const fresh = buildApp(ctx().dialect, { PAYROLL_EXPORT_RATE_LIMIT: '' });
    try {
      const priya = await fresh.login('priya');
      const attempt = () =>
        request(fresh.app).post('/api/payroll/exports').set('Origin', ORIGIN).set('Cookie', priya).send({});
      for (let i = 0; i < 10; i += 1) {
        expect((await attempt()).status).toBe(200);
      }
      const limited = await attempt();
      expect(limited.status).toBe(429);
      expect(limited.body).toMatchObject({ error: { code: 'RATE_LIMITED' } });
    } finally {
      await fresh.database.close();
    }
  });
});

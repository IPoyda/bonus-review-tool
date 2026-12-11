import request from 'supertest';
import { expect, it } from 'vitest';

import { createOrganizationModule, scopeFor } from '../../../src/modules/organization/index.js';
import type { EmployeeId, Principal, TeamId, UserId } from '../../../src/shared/types.js';
import { describeApiOnBothDialects } from '../../helpers/api.js';
import { SEED_IDS } from '../../helpers/seed-ids.js';

const T = SEED_IDS.teams;
const principal = (user: keyof typeof SEED_IDS.users, role: Principal['role']): Principal => ({
  userId: SEED_IDS.users[user] as UserId,
  email: `${user}@example.com`,
  role,
});

describeApiOnBothDialects('organization', (ctx) => {
  const api = () =>
    createOrganizationModule({
      read: ctx().db,
      authenticate: (_req, _res, next) => {
        next();
      },
    }).api;

  it('AC-007.1: listEmployees honours the team scope, and an empty scope is empty (never "all")', async () => {
    const payments = await api().listEmployees({ kind: 'teams', teamIds: [T.payments as TeamId] });
    expect(payments.map((e) => e.name)).toEqual(['Aisha Rahman', 'Ben Walsh', 'Carla Mendes', 'Dev Patel']);
    expect(payments.every((e) => e.teamId === T.payments)).toBe(true);
    expect(await api().listEmployees({ kind: 'teams', teamIds: [] })).toEqual([]);
    expect(await api().listEmployees({ kind: 'all' })).toHaveLength(10);
  });

  it('AC-007.2: search is literal and case-insensitive (S2 regression)', async () => {
    for (const term of ["' OR '1'='1", '%', '_']) {
      expect(await api().listEmployees({ kind: 'all' }, term), term).toEqual([]);
    }
    expect((await api().listEmployees({ kind: 'all' }, 'aisha')).map((e) => e.name)).toEqual([
      'Aisha Rahman',
    ]);
    expect((await api().listEmployees({ kind: 'all' }, '  ')).length).toBe(10);
  });

  it('AC-007.2: a search term over 100 characters is a validation error', async () => {
    await expect(api().listEmployees({ kind: 'all' }, 'x'.repeat(101))).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
  });

  it('AC-007.3: scopeFor maps People to all and each manager to exactly their team', async () => {
    expect(await scopeFor(principal('priya', 'people'), api())).toEqual({ kind: 'all' });
    for (const [user, team] of [
      ['maya', T.payments],
      ['tom', T.growth],
      ['lena', T.data],
    ] as const) {
      expect(await scopeFor(principal(user, 'manager'), api())).toEqual({ kind: 'teams', teamIds: [team] });
    }
  });

  it('returns salaries as exact cents and supports batch lookup', async () => {
    const e = SEED_IDS.employees;
    const found = await api().getEmployees([
      e.aisha as EmployeeId,
      e.jonas as EmployeeId,
      e.aisha as EmployeeId,
    ]);
    expect(found.size).toBe(2);
    expect(found.get(e.aisha as EmployeeId)).toMatchObject({
      name: 'Aisha Rahman',
      baseSalaryCents: 9_500_000,
      teamName: 'Payments',
    });
    expect(await api().getEmployee('0190a000-0003-7000-8000-000000000099' as EmployeeId)).toBeNull();
  });

  it('AC-007.4: GET /api/teams is scoped, needs a session and carries no money', async () => {
    const { app, login } = ctx();
    expect((await request(app).get('/api/teams')).status).toBe(401);
    const asMaya = await request(app)
      .get('/api/teams')
      .set('Cookie', await login('maya'));
    expect(asMaya.status).toBe(200);
    expect(asMaya.body).toEqual([{ id: T.payments, name: 'Payments' }]);
    const asPeople = await request(app)
      .get('/api/teams')
      .set('Cookie', await login('priya'));
    expect((asPeople.body as { name: string }[]).map((t) => t.name)).toEqual(['Data', 'Growth', 'Payments']);
    expect(JSON.stringify(asPeople.body)).not.toMatch(/salary|budget|amount/i);
  });
});

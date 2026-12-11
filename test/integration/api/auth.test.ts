import { Router } from 'express';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';

import { createApp } from '../../../src/app.js';
import { loadConfig } from '../../../src/config/index.js';
import { createUnitOfWork } from '../../../src/db/unit-of-work.js';
import { createAuthModule } from '../../../src/modules/auth/index.js';
import { createLogger } from '../../../src/shared/logger.js';
import { systemClock } from '../../../src/shared/clock.js';
import { buildApp, describeApiOnBothDialects, ORIGIN, type SeedUser } from '../../helpers/api.js';
import { openDatabase } from '../../helpers/databases.js';
import { SEED_IDS } from '../../helpers/seed-ids.js';

describeApiOnBothDialects('auth', (ctx) => {
  it('AC-006.1: spoofed identity headers without a session get 401', async () => {
    const { app } = ctx();
    const spoof = (req: request.Test) =>
      req
        .set('Origin', ORIGIN)
        .set('X-Role', 'people')
        .set('X-User-Email', 'priya.shah@example.com')
        .query({ key: 'letmein' });
    const anyId = SEED_IDS.employees.aisha;
    for (const [label, res] of [
      ['GET /api/me', await spoof(request(app).get('/api/me'))],
      ['POST /api/auth/logout', await spoof(request(app).post('/api/auth/logout'))],
      ['GET /api/teams', await spoof(request(app).get('/api/teams'))],
      ['GET /api/review-sheet', await spoof(request(app).get('/api/review-sheet'))],
      ['GET history', await spoof(request(app).get(`/api/allocations/${anyId}/history`))],
      [
        'PUT allocation',
        await spoof(
          request(app).put(`/api/employees/${anyId}/allocation`).send({ amount: 1, justification: 'x' }),
        ),
      ],
      [
        'POST approve',
        await spoof(request(app).post(`/api/allocations/${anyId}/approve`).send({ expectedVersion: 1 })),
      ],
      ['POST payroll export', await spoof(request(app).post('/api/payroll/exports').send({}))],
    ] as const) {
      expect(res.status, label).toBe(401);
      expect(res.body).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
    }
  });

  it.each<[SeedUser, string]>([
    ['maya', 'manager'],
    ['tom', 'manager'],
    ['lena', 'manager'],
    ['priya', 'people'],
  ])('AC-006.3: logging in as %s yields role %s from the server', async (user, role) => {
    const { app, login } = ctx();
    const res = await request(app)
      .get('/api/me')
      .set('Cookie', await login(user));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: SEED_IDS.users[user], role });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('AC-006.3: an unknown or malformed user id gets 401', async () => {
    const { app } = ctx();
    for (const userId of ['0190a000-0001-7000-8000-000000000099', 'not-a-uuid', "' OR 1=1 --"]) {
      const res = await request(app).post('/api/auth/dev-login').set('Origin', ORIGIN).send({ userId });
      expect(res.status).toBe(401);
    }
  });

  it('lists dev users without emails', async () => {
    const res = await request(ctx().app).get('/api/auth/dev-users');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(4);
    expect(JSON.stringify(res.body)).not.toContain('@');
  });

  it('AC-006.4: the cookie is HttpOnly, SameSite=Strict, Path=/ and carries no email or role', async () => {
    const res = await request(ctx().app)
      .post('/api/auth/dev-login')
      .set('Origin', ORIGIN)
      .send({ userId: SEED_IDS.users.priya });
    const header = (res.headers['set-cookie'] as unknown as string[])[0] ?? '';
    expect(header).toMatch(/^brt_session=/);
    expect(header).toContain('HttpOnly');
    expect(header).toContain('SameSite=Strict');
    expect(header).toContain('Path=/');
    expect(header).not.toContain('Secure');
    const value = decodeURIComponent(header.split(';')[0]?.split('=')[1] ?? '');
    const payload = Buffer.from(value.split('.')[0] ?? '', 'base64url').toString('utf8');
    expect(payload).not.toMatch(/@|people|manager/);
  });

  it('AC-006.2: a session captured before logout is rejected afterwards (session_version)', async () => {
    const { app, login } = ctx();
    const cookie = await login('maya');
    const other = await login('maya');
    expect(
      (await request(app).post('/api/auth/logout').set('Origin', ORIGIN).set('Cookie', cookie)).status,
    ).toBe(204);
    expect((await request(app).get('/api/me').set('Cookie', cookie)).status).toBe(401);
    expect((await request(app).get('/api/me').set('Cookie', other)).status).toBe(401);
    expect(
      (
        await request(app)
          .get('/api/me')
          .set('Cookie', await login('maya'))
      ).status,
    ).toBe(200);
  });

  it('AC-006.2: a session of a user deleted after login is rejected', async () => {
    const { app, login, db } = ctx();
    const cookie = await login('tom');
    await db.db
      .updateTable('teams')
      .set({ manager_user_id: SEED_IDS.users.lena })
      .where('manager_user_id', '=', SEED_IDS.users.tom)
      .execute();
    await db.db.deleteFrom('users').where('id', '=', SEED_IDS.users.tom).execute();
    expect((await request(app).get('/api/me').set('Cookie', cookie)).status).toBe(401);
  });

  it('AC-006.2: tampered and garbage cookies are rejected', async () => {
    const { app, login } = ctx();
    const cookie = await login('maya');
    const [name, value = ''] = cookie.split('=');
    const [payload = '', signature = ''] = value.split('.');
    const forged = Buffer.from(
      JSON.stringify({
        ...JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')),
        sub: SEED_IDS.users.priya,
      }),
    ).toString('base64url');
    for (const bad of [`${name ?? ''}=${forged}.${signature}`, `${name ?? ''}=garbage`, `${name ?? ''}=`]) {
      expect((await request(app).get('/api/me').set('Cookie', bad)).status).toBe(401);
    }
  });

  it('AC-006.5: requireRole answers 403 to a manager and passes a People user', async () => {
    const { login } = ctx();
    const built = buildApp(ctx().dialect);
    const config = loadConfig({
      NODE_ENV: 'test',
      APP_ORIGIN: ORIGIN,
      AUTH_MODE: 'dev-stub',
      SESSION_SECRET: 'integration-test-secret-'.padEnd(40, 'x'),
      DB_DIALECT: ctx().dialect,
      MYSQL_URL: 'mysql://u:p@localhost:3306/b',
      POSTGRES_URL: 'postgres://u:p@localhost:5432/b',
    });
    const auth = createAuthModule({
      db: built.database.db,
      uow: createUnitOfWork(built.database),
      clock: systemClock,
      mode: 'dev-stub',
      sessionSecret: config.auth.sessionSecret,
      sessionTtlMinutes: 60,
      loginRateLimitPerMinute: 1000,
      secureCookies: false,
    });
    const probe = Router();
    probe.get('/people-only', auth.authenticate, auth.requireRole('people'), (_req, res) => {
      res.json({ ok: true });
    });
    const app = createApp({
      config,
      logger: createLogger({ level: 'fatal', service: 'test', env: 'test' }),
      modules: [auth.router, { basePath: '/api/probe', router: probe }],
      health: [],
    });
    try {
      const managerRes = await request(app)
        .get('/api/probe/people-only')
        .set('Cookie', await login('maya'));
      expect(managerRes.status).toBe(403);
      expect(managerRes.body).toMatchObject({ error: { code: 'FORBIDDEN' } });
      expect(
        (
          await request(app)
            .get('/api/probe/people-only')
            .set('Cookie', await login('priya'))
        ).status,
      ).toBe(200);
    } finally {
      await built.database.close();
    }
  });

  it('rate-limits dev-login per client (S13)', async () => {
    const built = buildApp(ctx().dialect, { AUTH_LOGIN_RATE_LIMIT: '3' });
    try {
      const attempt = () =>
        request(built.app)
          .post('/api/auth/dev-login')
          .set('Origin', ORIGIN)
          .send({ userId: SEED_IDS.users.maya });
      for (let i = 0; i < 3; i += 1) {
        expect((await attempt()).status).toBe(204);
      }
      const limited = await attempt();
      expect(limited.status).toBe(429);
      expect(limited.body).toMatchObject({ error: { code: 'RATE_LIMITED' } });
    } finally {
      await built.database.close();
    }
  });
});

describe('auth module in a non-dev mode (AC-006.3)', () => {
  const handle = openDatabase('mysql', 1);
  afterAll(async () => {
    await handle.close();
  });

  it('does not mount dev-login or dev-users at all', async () => {
    const auth = createAuthModule({
      db: handle.db,
      uow: createUnitOfWork(handle),
      clock: systemClock,
      mode: 'oidc',
      sessionSecret: 'x'.repeat(40),
      sessionTtlMinutes: 60,
      loginRateLimitPerMinute: 10,
      secureCookies: true,
    });
    const config = loadConfig({
      NODE_ENV: 'test',
      APP_ORIGIN: ORIGIN,
      AUTH_MODE: 'dev-stub',
      SESSION_SECRET: 'x'.repeat(40),
      MYSQL_URL: 'mysql://u:p@localhost:3306/b',
    });
    const app = createApp({
      config,
      logger: createLogger({ level: 'fatal', service: 't', env: 't' }),
      modules: [auth.router],
      health: [],
    });
    expect(
      (
        await request(app)
          .post('/api/auth/dev-login')
          .set('Origin', ORIGIN)
          .send({ userId: SEED_IDS.users.maya })
      ).status,
    ).toBe(404);
    expect((await request(app).get('/api/auth/dev-users')).status).toBe(404);
  });
});

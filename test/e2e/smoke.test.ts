import { randomUUID } from 'node:crypto';

import { beforeAll, describe, expect, it } from 'vitest';

import { SEED_IDS } from '../helpers/seed-ids.js';

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000';
const ORIGIN = new URL(BASE_URL).origin;
const EXPECTED_DIALECT = process.env.E2E_DIALECT;
const RUN = randomUUID().slice(0, 8);

interface Session {
  cookie: string;
}

async function call(
  path: string,
  options: { method?: string; body?: unknown; session?: Session; headers?: Record<string, string> } = {},
): Promise<Response> {
  const headers: Record<string, string> = { Origin: ORIGIN, ...options.headers };
  if (options.session) {
    headers.Cookie = options.session.cookie;
  }
  const init: RequestInit = { method: options.method ?? 'GET', headers, redirect: 'manual' };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }
  return fetch(`${BASE_URL}${path}`, init);
}

async function login(userId: string): Promise<Session> {
  const res = await call('/api/auth/dev-login', { method: 'POST', body: { userId } });
  expect(res.status).toBe(204);
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .find((c) => c?.startsWith('brt_session='));
  if (cookie === undefined) {
    throw new Error('dev-login set no session cookie');
  }
  return { cookie };
}

interface Row {
  employeeId: string;
  teamName: string;
  allocation: { id: string; status: string; version: number } | null;
}

async function reviewSheet(session: Session): Promise<{ teams: { teamName: string }[]; rows: Row[] }> {
  const res = await call('/api/review-sheet', { session });
  expect(res.status).toBe(200);
  return (await res.json()) as { teams: { teamName: string }[]; rows: Row[] };
}

const ben = SEED_IDS.employees.ben;

describe(`AC-017.1: smoke test against the composed stack (${BASE_URL})`, () => {
  beforeAll(async () => {
    const deadline = Date.now() + 30_000;
    for (;;) {
      const ready = await fetch(`${BASE_URL}/readyz`).then(
        (res) => res.ok,
        () => false,
      );
      if (ready) {
        return;
      }
      if (Date.now() > deadline) {
        throw new Error(`stack not ready at ${BASE_URL}; is it running?`);
      }
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }, 45_000);

  it('S4, S7: serves the page under a strict CSP, and nothing outside public/', async () => {
    const page = await call('/');
    expect(page.status).toBe(200);
    const csp = page.headers.get('content-security-policy') ?? '';
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain('unsafe-inline');
    for (const path of ['/package.json', '/server.txt', '/dist/main.js', '/.env']) {
      expect((await call(path)).status, path).toBe(404);
    }
  });

  it('AC-003.5: health and readiness answer, on the expected database', async () => {
    expect((await call('/healthz')).status).toBe(200);
    const ready = await call('/readyz');
    expect(ready.status).toBe(200);
    const { checks } = (await ready.json()) as { checks: Record<string, string> };
    if (EXPECTED_DIALECT !== undefined) {
      expect(checks).toMatchObject({ [`database:${EXPECTED_DIALECT}`]: 'up' });
    }
  });

  it('S1 / AC-006.1: spoofed identity headers get 401', async () => {
    const res = await call('/api/review-sheet', {
      headers: { 'X-Role': 'people', 'X-User-Email': 'priya.shah@example.com' },
    });
    expect(res.status).toBe(401);
  });

  let version: number;
  let allocationId: string;

  it('BR4, BR2 / C1: Maya sees only Payments and cannot exceed its budget', async () => {
    const maya = await login(SEED_IDS.users.maya);
    const sheet = await reviewSheet(maya);
    expect(sheet.teams.map((t) => t.teamName)).toEqual(['Payments']);
    expect(new Set(sheet.rows.map((r) => r.teamName))).toEqual(new Set(['Payments']));

    const current = sheet.rows.find((r) => r.employeeId === ben)?.allocation;
    const expected = current ? { expectedVersion: current.version } : {};
    const over = await call(`/api/employees/${ben}/allocation`, {
      method: 'PUT',
      session: maya,
      body: { amount: '12000', justification: `e2e ${RUN}`, ...expected },
    });
    expect(over.status).toBe(422);
    expect(await over.json()).toMatchObject({ error: { code: 'TEAM_BUDGET_EXCEEDED' } });

    const saved = await call(`/api/employees/${ben}/allocation`, {
      method: 'PUT',
      session: maya,
      body: { amount: '6000', justification: `e2e ${RUN}`, ...expected },
    });
    expect(saved.status).toBe(200);
    const allocation = (await saved.json()) as {
      id: string;
      status: string;
      version: number;
      amount: number;
    };
    expect(allocation).toMatchObject({ status: 'pending', amount: 6000 });
    ({ id: allocationId, version } = allocation);
  });

  it('BR5, D6, D4 / S12: Priya approves the version she saw; the CSV holds approved rows only', async () => {
    const priya = await login(SEED_IDS.users.priya);
    const approved = await call(`/api/allocations/${allocationId}/approve`, {
      method: 'POST',
      session: priya,
      body: { expectedVersion: version },
    });
    expect(approved.status).toBe(200);
    expect(await approved.json()).toMatchObject({ status: 'approved' });

    const csv = await call('/api/payroll/exports', { method: 'POST', session: priya, body: {} });
    expect(csv.status).toBe(200);
    expect(csv.headers.get('content-type')).toMatch(/^text\/csv/);
    const text = await csv.text();
    expect(text).toContain('\r\n');
    expect(text).toContain(ben);
    expect(text).not.toContain(SEED_IDS.employees.carla);

    expect((await call('/api/auth/logout', { method: 'POST', session: priya })).status).toBe(204);
    expect((await call('/api/me', { session: priya })).status).toBe(401);
  });
});

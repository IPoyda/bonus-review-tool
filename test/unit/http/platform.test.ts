import { Writable } from 'node:stream';

import { Router } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from '../../../src/app.js';
import { loadConfig } from '../../../src/config/index.js';
import type { HealthCheck } from '../../../src/modules/health/index.js';
import { AppError } from '../../../src/shared/errors.js';
import { createLogger } from '../../../src/shared/logger.js';

const ORIGIN = 'http://localhost:3000';
const EXPECTED_CSP =
  "default-src 'self';script-src 'self';style-src 'self';img-src 'self' data:;object-src 'none';" +
  "base-uri 'none';frame-ancestors 'none';form-action 'self'";

function setup(options: { health?: HealthCheck[]; env?: Record<string, string> } = {}) {
  const lines: string[] = [];
  const sink = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(...chunk.toString('utf8').trim().split('\n'));
      done();
    },
  });
  const config = loadConfig({
    NODE_ENV: 'test',
    APP_ORIGIN: ORIGIN,
    AUTH_MODE: 'dev-stub',
    SESSION_SECRET: 'x'.repeat(32),
    MYSQL_URL: 'mysql://u:p@localhost:3306/b',
    ...options.env,
  });
  const logger = createLogger({ level: 'debug', service: 'test', env: 'test' }, sink);

  const router = Router();
  router.get('/sync-throw', () => {
    throw new Error('SELECT * FROM employees -- driver says: boom');
  });
  router.get('/async-reject', async () => {
    await Promise.resolve();
    throw new Error('ER_DUP_ENTRY: Duplicate entry for salary 95000');
  });
  router.get('/expected', () => {
    throw new AppError('TEAM_BUDGET_EXCEEDED', 'Team budget exceeded');
  });
  router.post('/echo', (req, res) => {
    res.json({ received: req.body as unknown });
  });
  router.get('/ip', (req, res) => {
    res.json({ ip: req.ip });
  });
  router.get('/item/:id', (req, res) => {
    res.json({ id: req.params.id });
  });

  const app = createApp({
    config,
    logger,
    modules: [{ basePath: '/api/test', router }],
    health: options.health ?? [],
    healthCheckTimeoutMs: 200,
  });
  return { app, logs: () => lines.join('\n') };
}

const check = (name: string, critical: boolean, status: 'up' | 'down' | 'throws' | 'hangs'): HealthCheck => ({
  name,
  critical,
  check: () => {
    if (status === 'throws') {
      return Promise.reject(new Error('connection refused'));
    }
    if (status === 'hangs') {
      return new Promise(() => undefined);
    }
    return Promise.resolve(status);
  },
});

describe('static files (AC-003.1, S7)', () => {
  it.each(['/server.txt', '/package.json', '/.env', '/src/main.ts', '/legacy/server.txt', '/docs/plan.md'])(
    'does not serve %s',
    async (path) => {
      const res = await request(setup().app).get(path);
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
    },
  );

  it('serves the UI with the exact CSP and nosniff headers', async () => {
    const res = await request(setup().app).get('/');
    expect(res.status).toBe(200);
    expect(res.type).toBe('text/html');
    expect(res.headers['content-security-policy']).toBe(EXPECTED_CSP);
    expect(res.headers['content-security-policy']).not.toContain('upgrade-insecure-requests');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['strict-transport-security']).toBeUndefined();
  });
});

describe('error contract (AC-003.2, S8, S11)', () => {
  it.each(['/api/test/sync-throw', '/api/test/async-reject'])(
    '%s yields a generic 500 and the process keeps serving',
    async (path) => {
      const { app, logs } = setup();
      const res = await request(app).get(path);
      expect(res.status).toBe(500);
      expect(res.body).toEqual({
        error: { code: 'INTERNAL', message: 'Internal server error', requestId: res.headers['x-request-id'] },
      });
      const body = JSON.stringify(res.body);
      for (const leak of ['stack', 'SELECT', 'driver', 'ER_DUP_ENTRY', '95000']) {
        expect(body).not.toContain(leak);
      }
      expect(logs()).toContain(String(res.headers['x-request-id']));
      expect((await request(app).get('/healthz')).status).toBe(200);
    },
  );

  it('maps an AppError to its status and code', async () => {
    const res = await request(setup().app).get('/api/test/expected');
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({
      error: { code: 'TEAM_BUDGET_EXCEEDED', message: 'Team budget exceeded' },
    });
  });

  it('answers unknown API routes with NOT_FOUND', async () => {
    const res = await request(setup().app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });

  it('rejects malformed JSON with VALIDATION_FAILED, without echoing the input', async () => {
    const res = await request(setup().app)
      .post('/api/test/echo')
      .set('Origin', ORIGIN)
      .set('Content-Type', 'application/json')
      .send('{"amount": 95000,');
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
    expect(JSON.stringify(res.body)).not.toContain('95000');
  });
});

describe('request IDs', () => {
  it('generates a UUIDv7 and echoes it', async () => {
    const res = await request(setup().app).get('/healthz');
    expect(res.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('reuses a well-formed caller ID and replaces a malformed one', async () => {
    const app = setup().app;
    expect(
      (await request(app).get('/healthz').set('X-Request-Id', 'trace-1234abcd')).headers['x-request-id'],
    ).toBe('trace-1234abcd');
    const injected = await request(app).get('/healthz').set('X-Request-Id', '<script>alert(1)</script>');
    expect(injected.headers['x-request-id']).not.toContain('<');
  });
});

describe('cross-origin and body limits (AC-003.4, S10)', () => {
  it('rejects a write from another origin, and a write without an Origin header', async () => {
    const app = setup().app;
    const evil = await request(app)
      .post('/api/test/echo')
      .set('Origin', 'https://evil.example')
      .send({ a: 1 });
    expect(evil.status).toBe(403);
    expect(evil.body).toMatchObject({ error: { code: 'FORBIDDEN' } });
    expect((await request(app).post('/api/test/echo').send({ a: 1 })).status).toBe(403);
  });

  it('accepts a write from the configured origin', async () => {
    const res = await request(setup().app).post('/api/test/echo').set('Origin', ORIGIN).send({ a: 1 });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ received: { a: 1 } });
  });

  it('rejects a CORS preflight from another origin and answers one from the configured origin', async () => {
    const app = setup().app;
    const evil = await request(app)
      .options('/api/test/echo')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'POST');
    expect(evil.status).toBe(403);
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
    const ok = await request(app)
      .options('/api/test/echo')
      .set('Origin', ORIGIN)
      .set('Access-Control-Request-Method', 'POST');
    expect(ok.status).toBe(204);
    expect(ok.headers['access-control-allow-origin']).toBe(ORIGIN);
  });

  it('rejects a JSON body over 10 kB with 413', async () => {
    const res = await request(setup().app)
      .post('/api/test/echo')
      .set('Origin', ORIGIN)
      .send({ justification: 'x'.repeat(11 * 1024) });
    expect(res.status).toBe(413);
    expect(res.body).toMatchObject({ error: { code: 'PAYLOAD_TOO_LARGE' } });
  });

  it('accepts an API write without a body, as browsers send it (Content-Length: 0)', async () => {
    const res = await request(setup().app)
      .post('/api/test/echo')
      .set('Origin', ORIGIN)
      .set('Content-Length', '0');
    expect(res.status).toBe(200);
  });

  it('rejects non-JSON API writes with 415', async () => {
    const res = await request(setup().app)
      .post('/api/test/echo')
      .set('Origin', ORIGIN)
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('amount=1');
    expect(res.status).toBe(415);
    expect(res.body).toMatchObject({ error: { code: 'UNSUPPORTED_MEDIA_TYPE' } });
  });
});

describe('path case cannot bypass the write guards (review 2)', () => {
  it('rejects /API/... writes without an allowed Origin', async () => {
    const app = setup().app;
    const res = await request(app).post('/API/test/echo').send({ a: 1 });
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: { code: 'FORBIDDEN' } });
    const evil = await request(app)
      .post('/Api/Test/Echo')
      .set('Origin', 'https://evil.example')
      .set('Content-Type', 'text/plain')
      .send('{"a":1}');
    expect(evil.status).toBe(403);
  });

  it('routes are case-sensitive, so /API/... never reaches an /api handler', async () => {
    const res = await request(setup().app).post('/API/test/echo').set('Origin', ORIGIN).send({ a: 1 });
    expect(res.status).toBe(404);
  });
});

describe('client errors are 4xx, not 500 (review 2)', () => {
  it('maps an unsupported charset to 415', async () => {
    const res = await request(setup().app)
      .post('/api/test/echo')
      .set('Origin', ORIGIN)
      .set('Content-Type', 'application/json; charset=latin1')
      .send('{"a":1}');
    expect(res.status).toBe(415);
    expect(res.body).toMatchObject({ error: { code: 'UNSUPPORTED_MEDIA_TYPE' } });
  });

  it('maps an unsupported content encoding to 415', async () => {
    const res = await request(setup().app)
      .post('/api/test/echo')
      .set('Origin', ORIGIN)
      .set('Content-Type', 'application/json')
      .set('Content-Encoding', 'compress')
      .send('{"a":1}');
    expect(res.status).toBe(415);
  });

  it('maps a malformed percent-encoded route parameter to 400', async () => {
    const res = await request(setup().app).get('/api/test/item/%E0%A4%A');
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
  });
});

describe('health (AC-003.5)', () => {
  it('is ready when every critical check is up, even if a non-critical one is down', async () => {
    const app = setup({ health: [check('database', true, 'up'), check('optional', false, 'down')] }).app;
    const res = await request(app).get('/readyz');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'up',
      checks: { database: 'up', optional: 'down' },
      flags: { dialect: 'mysql' },
    });
    expect((await request(app).get('/healthz')).status).toBe(200);
  });

  it('treats a hanging check as down after the timeout', async () => {
    const app = setup({ health: [check('database', true, 'hangs')] }).app;
    const started = Date.now();
    const res = await request(app).get('/readyz');
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ checks: { database: 'down' } });
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it.each(['down', 'throws'] as const)(
    'is not ready when the database check %s, while /healthz stays up',
    async (mode) => {
      const app = setup({ health: [check('database', true, mode), check('optional', false, 'up')] }).app;
      const res = await request(app).get('/readyz');
      expect(res.status).toBe(503);
      expect(res.body).toMatchObject({ status: 'down', checks: { database: 'down' } });
      expect((await request(app).get('/healthz')).status).toBe(200);
    },
  );
});

describe('request logging (SPEC-003)', () => {
  it('logs the route template, never the raw query string', async () => {
    const { app, logs } = setup();
    await request(app).get('/api/test/expected?search=Aisha%20Rahman');
    expect(logs()).toContain('"route":"/api/test/expected"');
    expect(logs()).not.toContain('Aisha');
  });
});

describe('client address behind a proxy (SPEC-002, TRUST_PROXY)', () => {
  const ipOf = async (env: Record<string, string>) => {
    const { app } = setup({ env });
    const res = await request(app).get('/api/test/ip').set('X-Forwarded-For', '6.6.6.6, 10.0.0.7');
    return (res.body as { ip: string }).ip;
  };

  it('ignores X-Forwarded-For by default', async () => {
    expect(await ipOf({})).not.toBe('6.6.6.6');
    expect(await ipOf({})).not.toBe('10.0.0.7');
  });

  it('takes the address the trusted proxy appended, never one the client wrote', async () => {
    expect(await ipOf({ TRUST_PROXY: '1' })).toBe('10.0.0.7');
  });
});

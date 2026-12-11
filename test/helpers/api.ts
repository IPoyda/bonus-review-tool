import { Writable } from 'node:stream';

import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, inject } from 'vitest';

import { createApp } from '../../src/app.js';
import { createModules } from '../../src/bootstrap.js';
import { loadConfig } from '../../src/config/index.js';
import { createDatabaseHandle, type DatabaseHandle } from '../../src/db/connection.js';
import { seed } from '../../src/db/seeds/seed.js';
import { createLogger } from '../../src/shared/logger.js';
import { DIALECTS, type Dialect } from '../../src/shared/types.js';
import { resetDatabase } from './databases.js';
import { SEED_IDS } from './seed-ids.js';

export const ORIGIN = 'http://localhost:3000';
export type SeedUser = keyof typeof SEED_IDS.users;

export interface ApiContext {
  readonly dialect: Dialect;
  readonly app: Express;
  readonly db: DatabaseHandle;
  readonly logs: () => string;
  readonly login: (user: SeedUser) => Promise<string>;
}

export function buildApp(dialect: Dialect, env: NodeJS.ProcessEnv = {}) {
  const urls = inject('databaseUrls');
  const config = loadConfig({
    NODE_ENV: 'test',
    APP_ORIGIN: ORIGIN,
    AUTH_MODE: 'dev-stub',
    SESSION_SECRET: 'integration-test-secret-'.padEnd(40, 'x'),
    AUTH_LOGIN_RATE_LIMIT: '1000',
    PAYROLL_EXPORT_RATE_LIMIT: '1000',
    DB_DIALECT: dialect,
    MYSQL_URL: urls.mysql,
    POSTGRES_URL: urls.postgres,
    LOG_LEVEL: 'info',
    ...env,
  });
  const lines: string[] = [];
  const sink = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(chunk.toString('utf8'));
      done();
    },
  });
  const logger = createLogger({ level: 'info', service: 'test', env: 'test' }, sink);
  const database = createDatabaseHandle(dialect, urls[dialect]);
  const { modules, health } = createModules({ config, database, logger });
  const app = createApp({ config, logger, modules, health });
  const login = async (user: SeedUser): Promise<string> => {
    const res = await request(app)
      .post('/api/auth/dev-login')
      .set('Origin', ORIGIN)
      .send({ userId: SEED_IDS.users[user] });
    if (res.status !== 204) {
      throw new Error(`login as ${user} failed with ${String(res.status)}`);
    }
    const cookie = res.headers['set-cookie'] as unknown as string[] | undefined;
    return (cookie?.[0] ?? '').split(';')[0] ?? '';
  };
  return { app, database, logs: () => lines.join(''), login };
}

export function describeApiOnBothDialects(name: string, suite: (ctx: () => ApiContext) => void): void {
  for (const dialect of DIALECTS) {
    describe(`${name} [${dialect}]`, () => {
      let built: ReturnType<typeof buildApp> | undefined;
      beforeAll(() => {
        built = buildApp(dialect);
      });
      afterAll(async () => {
        await built?.database.close();
      });
      beforeEach(async () => {
        if (!built) {
          return;
        }
        await resetDatabase(built.database);
        await seed(built.database);
      });
      suite(() => {
        if (!built) {
          throw new Error('app not ready');
        }
        const b = built;
        return { dialect, app: b.app, db: b.database, logs: b.logs, login: b.login };
      });
    });
  }
}

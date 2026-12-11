import { describe, expect, it } from 'vitest';

import { ConfigError, describeConfig, loadConfig } from './index.js';

const validEnv = (): NodeJS.ProcessEnv => ({
  NODE_ENV: 'test',
  APP_ORIGIN: 'http://localhost:3000',
  AUTH_MODE: 'dev-stub',
  SESSION_SECRET: 'a'.repeat(32),
  MYSQL_URL: 'mysql://app:secret-mysql-password@mysql.internal:3306/bonuses',
});

function issuesFor(env: NodeJS.ProcessEnv): readonly string[] {
  try {
    loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigError) {
      return error.issues;
    }
    throw error;
  }
  return [];
}

describe('loadConfig (SPEC-002)', () => {
  it('accepts a minimal valid environment and applies documented defaults', () => {
    const config = loadConfig(validEnv());
    expect(config).toMatchObject({
      env: 'test',
      port: 3000,
      logLevel: 'info',
      http: { appOrigins: ['http://localhost:3000'], trustProxy: false },
      auth: { mode: 'dev-stub', sessionTtlMinutes: 480, loginRateLimitPerMinute: 10 },
      db: { dialect: 'mysql' },
      payroll: { exportRateLimitPerMinute: 10 },
    });
  });

  it('treats empty strings as unset, so defaults still apply', () => {
    expect(loadConfig({ ...validEnv(), PORT: '', DB_DIALECT: '' }).port).toBe(3000);
  });

  describe('AC-002.1: validation rules name the offending variable', () => {
    it.each<[string, NodeJS.ProcessEnv, string]>([
      ['V1 missing secret', { SESSION_SECRET: undefined }, 'SESSION_SECRET'],
      ['V1 short secret', { SESSION_SECRET: 'a'.repeat(31) }, 'SESSION_SECRET'],
      ['V2 dev-stub in production', { NODE_ENV: 'production' }, 'AUTH_MODE'],
      ['V3 oidc not implemented', { AUTH_MODE: 'oidc' }, 'AUTH_MODE'],
      ['unknown dialect', { DB_DIALECT: 'oracle' }, 'DB_DIALECT'],
      ['V7 primary URL missing', { MYSQL_URL: undefined }, 'MYSQL_URL'],
      ['V7 PostgreSQL URL missing', { DB_DIALECT: 'postgres', POSTGRES_URL: undefined }, 'POSTGRES_URL'],
      ['V8 origin with a path', { APP_ORIGIN: 'http://localhost:3000/app' }, 'APP_ORIGIN'],
      ['V8 non-http origin', { APP_ORIGIN: 'ftp://localhost' }, 'APP_ORIGIN'],
      ['V8 one bad entry in a list', { APP_ORIGIN: 'http://localhost:3000,not-a-url' }, 'APP_ORIGIN'],
    ])('%s', (_label, overrides, variable) => {
      const issues = issuesFor({ ...validEnv(), ...overrides });
      expect(issues.length).toBeGreaterThan(0);
      expect(issues.every((issue) => issue.startsWith(`${variable}:`))).toBe(true);
    });

    it('V9: refuses MySQL public key retrieval in production, allows it elsewhere', () => {
      const url = 'mysql://u:p@db:3306/b?allowPublicKeyRetrieval=true';
      expect(issuesFor({ ...validEnv(), NODE_ENV: 'production', MYSQL_URL: url })).toContain(
        'MYSQL_URL: allowPublicKeyRetrieval is not allowed in production; production needs TLS, which is not supported yet (V9)',
      );
      expect(issuesFor({ ...validEnv(), MYSQL_URL: url })).toEqual([]);
    });

    it.each([
      ['MYSQL_URL', 'mysql//app:Sup3rSecretPw@db.internal:3306/bonuses'],
      ['POSTGRES_URL', 'postgres//app:Sup3rSecretPw@db.internal:5432/bonuses'],
      ['MYSQL_URL', 'not a url with Sup3rSecretPw'],
    ])('reports a malformed %s as a ConfigError without echoing it (review 2)', (variable, url) => {
      const env = {
        ...validEnv(),
        DB_DIALECT: 'postgres',
        POSTGRES_URL: 'postgres://u:p@pg:5432/b',
        [variable]: url,
      };
      let thrown: unknown;
      try {
        loadConfig(env);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(ConfigError);
      const issues = (thrown as ConfigError).issues;
      expect(issues.some((issue) => issue.startsWith(`${variable}:`))).toBe(true);
      expect(JSON.stringify(issues)).not.toContain('Sup3rSecretPw');
      expect((thrown as Error).message).not.toContain('Sup3rSecretPw');
    });

    it('V10: MYSQL_URL accepts only the allowPublicKeyRetrieval query parameter (review 2)', () => {
      for (const param of [
        'multipleStatements=true',
        'decimalNumbers=true',
        'dateStrings=true',
        'timezone=local',
      ]) {
        expect(issuesFor({ ...validEnv(), MYSQL_URL: `mysql://u:p@db:3306/b?${param}` })).toEqual([
          'MYSQL_URL: only the allowPublicKeyRetrieval query parameter is supported (V10)',
        ]);
      }
      expect(
        issuesFor({ ...validEnv(), MYSQL_URL: 'mysql://u:p@db:3306/b?allowPublicKeyRetrieval=true' }),
      ).toEqual([]);
    });

    it('reports every problem at once, not only the first', () => {
      const issues = issuesFor({
        ...validEnv(),
        SESSION_SECRET: 'short',
        PORT: 'not-a-port',
        TRUST_PROXY: 'yes',
        DB_DIALECT: 'oracle',
      });
      const variables = issues.map((issue) => issue.split(':')[0]);
      expect(variables).toEqual(
        expect.arrayContaining(['SESSION_SECRET', 'PORT', 'TRUST_PROXY', 'DB_DIALECT']),
      );
    });

    it('accepts a URL for the unused dialect and ignores it (V7)', () => {
      expect(issuesFor({ ...validEnv(), POSTGRES_URL: 'postgres://u:p@pg:5432/b' })).toEqual([]);
    });

    it('rejects malformed booleans and numbers instead of guessing', () => {
      expect(issuesFor({ ...validEnv(), TRUST_PROXY: 'yes' })[0]).toMatch(/^TRUST_PROXY:/);
      expect(issuesFor({ ...validEnv(), PORT: '1.5' })[0]).toMatch(/^PORT:/);
    });
  });

  describe('TRUST_PROXY: a hop count, never "trust everything"', () => {
    it('defaults to trusting no proxy', () => {
      expect(loadConfig(validEnv()).http.trustProxy).toBe(false);
      expect(loadConfig({ ...validEnv(), TRUST_PROXY: 'false' }).http.trustProxy).toBe(false);
    });

    it('accepts the number of proxies in front of the app', () => {
      expect(loadConfig({ ...validEnv(), TRUST_PROXY: '1' }).http.trustProxy).toBe(1);
      expect(loadConfig({ ...validEnv(), TRUST_PROXY: '2' }).http.trustProxy).toBe(2);
    });

    it.each(['true', '0', '-1', '6', '1.5'])('rejects %j', (value) => {
      expect(issuesFor({ ...validEnv(), TRUST_PROXY: value })[0]).toMatch(/^TRUST_PROXY:/);
    });
  });

  describe('AC-002.3: the database dialect (ADR-0007)', () => {
    it('runs on MySQL by default and on PostgreSQL when asked', () => {
      expect(loadConfig(validEnv()).db.dialect).toBe('mysql');
      const pg = loadConfig({
        ...validEnv(),
        DB_DIALECT: 'postgres',
        POSTGRES_URL: 'postgres://u:p@pg:5432/b',
      });
      expect(pg.db.dialect).toBe('postgres');
    });

    it('V12: refuses PostgreSQL in production, where only MySQL is supported', () => {
      const issues = issuesFor({
        ...validEnv(),
        NODE_ENV: 'production',
        DB_DIALECT: 'postgres',
        POSTGRES_URL: 'postgres://u:p@pg:5432/b',
      });
      expect(issues.some((issue) => issue.startsWith('DB_DIALECT:') && issue.includes('(V12)'))).toBe(true);
      expect(issuesFor({ ...validEnv(), NODE_ENV: 'production' }).some((i) => i.includes('(V12)'))).toBe(
        false,
      );
    });

    it('V9: says that production needs TLS, which is not supported yet', () => {
      const issues = issuesFor({
        ...validEnv(),
        NODE_ENV: 'production',
        MYSQL_URL: 'mysql://u:p@db:3306/b?allowPublicKeyRetrieval=true',
      });
      expect(issues.find((issue) => issue.includes('(V9)'))).toMatch(/TLS.*not supported yet/);
    });
  });

  describe('AC-002.4: describeConfig is safe to log', () => {
    it('contains the flags and no secret, password or full URL', () => {
      const config = loadConfig({
        ...validEnv(),
        DB_DIALECT: 'postgres',
        POSTGRES_URL: 'postgres://app:secret-pg-password@pg.internal:5432/bonuses',
      });
      const summary = describeConfig(config);
      expect(summary).toMatchObject({
        auth: { mode: 'dev-stub' },
        db: { dialect: 'postgres', host: 'pg.internal:5432' },
      });
      const serialized = JSON.stringify(summary);
      for (const leaked of [
        'a'.repeat(32),
        'secret-mysql-password',
        'secret-pg-password',
        'mysql://',
        'postgres://',
      ]) {
        expect(serialized).not.toContain(leaked);
      }
    });
  });
});

import { z } from 'zod';

import { DIALECTS, type Dialect } from '../shared/types.js';

export interface AppConfig {
  readonly env: 'development' | 'test' | 'production';
  readonly port: number;
  readonly logLevel: LogLevel;
  readonly http: {
    readonly appOrigins: readonly string[];
    readonly trustProxy: false | number;
  };
  readonly auth: {
    readonly mode: 'dev-stub' | 'oidc';
    readonly sessionSecret: string;
    readonly sessionTtlMinutes: number;
    readonly loginRateLimitPerMinute: number;
  };
  readonly db: {
    readonly dialect: Dialect;
    readonly urls: { readonly postgres?: string; readonly mysql?: string };
  };
  readonly payroll: { readonly exportRateLimitPerMinute: number };
}

export type LogLevel = 'fatal' | 'error' | 'warn' | 'info' | 'debug';

export class ConfigError extends Error {
  constructor(readonly issues: readonly string[]) {
    super(`Invalid configuration:\n  - ${issues.join('\n  - ')}`);
    this.name = 'ConfigError';
  }
}

const int = (min: number, max = Number.MAX_SAFE_INTEGER) =>
  z.coerce.number({ error: 'must be a number' }).int('must be an integer').min(min).max(max);
const dbUrl = (protocols: readonly string[]) =>
  z.string().refine((value) => URL.canParse(value) && protocols.includes(new URL(value).protocol), {
    error: `must be a URL using ${protocols.join(' or ')}`,
  });
const origin = z.string().refine(
  (value) => {
    try {
      const url = new URL(value);
      return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value;
    } catch {
      return false;
    }
  },
  { error: 'every entry must be an http(s) origin such as http://localhost:3000, without a path' },
);

const fields = {
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: int(1, 65_535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug']).default('info'),
  APP_ORIGIN: z
    .string({ error: 'is required' })
    .transform((value) => value.split(',').map((entry) => entry.trim()))
    .pipe(z.array(origin).min(1)),
  TRUST_PROXY: z
    .union([z.literal('false'), z.enum(['1', '2', '3', '4', '5'])], {
      error: 'must be "false" or the number of proxies in front of the app (1-5)',
    })
    .default('false')
    .transform((v) => (v === 'false' ? false : Number(v))),
  AUTH_MODE: z.enum(['dev-stub', 'oidc'], { error: 'must be "dev-stub" or "oidc"' }),
  SESSION_SECRET: z.string({ error: 'is required' }).min(32, 'must be at least 32 characters'),
  SESSION_TTL_MINUTES: int(1, 24 * 60).default(480),
  AUTH_LOGIN_RATE_LIMIT: int(1).default(10),
  DB_DIALECT: z.enum(DIALECTS, { error: 'must be "mysql" or "postgres"' }).default('mysql'),
  POSTGRES_URL: dbUrl(['postgres:', 'postgresql:']).optional(),
  MYSQL_URL: dbUrl(['mysql:']).optional(),
  PAYROLL_EXPORT_RATE_LIMIT: int(1).default(10),
} as const;

type Fields = typeof fields;
type Parsed = { [K in keyof Fields]?: z.output<Fields[K]> };

const URL_VARIABLE: Record<Dialect, 'POSTGRES_URL' | 'MYSQL_URL'> = {
  postgres: 'POSTGRES_URL',
  mysql: 'MYSQL_URL',
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const issues: string[] = [];
  const parsed: Parsed = {};
  const invalid = new Set<string>();

  for (const [name, schema] of Object.entries(fields) as [keyof Fields, z.ZodType][]) {
    const raw = env[name] === '' ? undefined : env[name];
    const result = schema.safeParse(raw);
    if (result.success) {
      (parsed as Record<string, unknown>)[name] = result.data;
    } else {
      invalid.add(name);
      if (raw === undefined) {
        issues.push(`${name}: is required`);
      } else {
        for (const issue of result.error.issues) {
          issues.push(`${name}: ${issue.message}`);
        }
      }
    }
  }

  const { NODE_ENV, AUTH_MODE, DB_DIALECT } = parsed;
  if (AUTH_MODE === 'dev-stub' && NODE_ENV === 'production') {
    issues.push('AUTH_MODE: "dev-stub" is not allowed when NODE_ENV=production (V2)');
  }
  if (AUTH_MODE === 'oidc') {
    issues.push('AUTH_MODE: "oidc" is not implemented yet (E2); refusing to start (V3)');
  }
  if (DB_DIALECT !== undefined) {
    const variable = URL_VARIABLE[DB_DIALECT];
    if (parsed[variable] === undefined && !invalid.has(variable)) {
      issues.push(`${variable}: is required because DB_DIALECT is ${DB_DIALECT} (V7)`);
    }
  }
  if (DB_DIALECT === 'postgres' && NODE_ENV === 'production') {
    issues.push('DB_DIALECT: "postgres" is for the test suite only; production runs on MySQL (V12)');
  }

  if (parsed.MYSQL_URL !== undefined) {
    const unsupported = [...new URL(parsed.MYSQL_URL).searchParams.keys()].filter(
      (key) => key !== 'allowPublicKeyRetrieval',
    );
    if (unsupported.length > 0) {
      issues.push('MYSQL_URL: only the allowPublicKeyRetrieval query parameter is supported (V10)');
    }
  }
  if (NODE_ENV === 'production' && parsed.MYSQL_URL !== undefined) {
    const params = new URL(parsed.MYSQL_URL).searchParams;
    if (params.get('allowPublicKeyRetrieval') === 'true') {
      issues.push(
        'MYSQL_URL: allowPublicKeyRetrieval is not allowed in production; production needs TLS, which is not supported yet (V9)',
      );
    }
  }

  if (issues.length > 0) {
    throw new ConfigError(issues);
  }
  return build(parsed as Required<Parsed>);
}

function build(p: Required<Parsed>): AppConfig {
  return {
    env: p.NODE_ENV,
    port: p.PORT,
    logLevel: p.LOG_LEVEL,
    http: { appOrigins: p.APP_ORIGIN, trustProxy: p.TRUST_PROXY },
    auth: {
      mode: p.AUTH_MODE,
      sessionSecret: p.SESSION_SECRET,
      sessionTtlMinutes: p.SESSION_TTL_MINUTES,
      loginRateLimitPerMinute: p.AUTH_LOGIN_RATE_LIMIT,
    },
    db: {
      dialect: p.DB_DIALECT,
      urls: {
        ...(p.POSTGRES_URL === undefined ? {} : { postgres: p.POSTGRES_URL }),
        ...(p.MYSQL_URL === undefined ? {} : { mysql: p.MYSQL_URL }),
      },
    },
    payroll: { exportRateLimitPerMinute: p.PAYROLL_EXPORT_RATE_LIMIT },
  };
}

export function describeConfig(config: AppConfig) {
  const url = config.db.urls[config.db.dialect];
  return {
    env: config.env,
    port: config.port,
    logLevel: config.logLevel,
    http: { appOrigins: config.http.appOrigins, trustProxy: config.http.trustProxy },
    auth: { mode: config.auth.mode, sessionTtlMinutes: config.auth.sessionTtlMinutes },
    db: {
      dialect: config.db.dialect,
      host: url === undefined ? null : new URL(url).host,
    },
  };
}

export interface DatabaseUrls {
  readonly postgres?: string;
  readonly mysql?: string;
}

export function loadDatabaseUrls(env: NodeJS.ProcessEnv = process.env): DatabaseUrls {
  const issues: string[] = [];
  const urls: { postgres?: string; mysql?: string } = {};
  for (const [dialect, name] of [
    ['postgres', 'POSTGRES_URL'],
    ['mysql', 'MYSQL_URL'],
  ] as const) {
    const raw = env[name] === '' ? undefined : env[name];
    if (raw === undefined) {
      continue;
    }
    const result = fields[name].safeParse(raw);
    if (result.success && result.data !== undefined) {
      urls[dialect] = result.data;
    } else {
      issues.push(`${name}: must be a ${dialect} URL`);
    }
  }
  if (
    urls.mysql !== undefined &&
    [...new URL(urls.mysql).searchParams.keys()].some((key) => key !== 'allowPublicKeyRetrieval')
  ) {
    issues.push('MYSQL_URL: only the allowPublicKeyRetrieval query parameter is supported (V10)');
  }
  if (issues.length > 0) {
    throw new ConfigError(issues);
  }
  return urls;
}

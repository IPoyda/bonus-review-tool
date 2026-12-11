# SPEC-002: Configuration and feature flags

- **Status:** Implemented
- **Milestone:** M3
- **Covers:** S6, ADR-0003 (stub guard), ADR-0007 (one database setting)
- **Depends on:** SPEC-001

## 1. Context & Objective

The prototype silently falls back to hardcoded credentials and a guessable key whenever a variable is missing (S6).

This increment introduces one validated configuration object, built once at startup from `process.env`. If a required value is missing, or the flags form an invalid combination, the process refuses to start. The auth-stub guard from ADR-0003 and the database setting from ADR-0007 are enforced here, so no other code has to re-check them.

## 2. Contracts / Interface

```ts
// src/config/index.ts
interface AppConfig {
  readonly env: 'development' | 'test' | 'production';
  readonly port: number;                                   // PORT, default 3000
  readonly logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug';  // LOG_LEVEL, default 'info'
  readonly http: {
    readonly appOrigins: readonly string[];                // APP_ORIGIN, comma-separated origins; Origin check + CORS
    readonly trustProxy: false | number;                   // TRUST_PROXY: "false" (default) or a hop count 1–5
  };
  readonly auth: {
    readonly mode: 'dev-stub' | 'oidc';                    // AUTH_MODE (required)
    readonly sessionSecret: string;                        // SESSION_SECRET (required, ≥ 32 chars, no default)
    readonly sessionTtlMinutes: number;                    // SESSION_TTL_MINUTES, default 480
    readonly loginRateLimitPerMinute: number;              // AUTH_LOGIN_RATE_LIMIT, default 10 (tests raise it)
  };
  readonly db: {
    readonly dialect: Dialect;                             // DB_DIALECT, default 'mysql' (ADR-0007)
    readonly urls: { readonly postgres?: string; readonly mysql?: string };     // POSTGRES_URL, MYSQL_URL
  };
  readonly payroll: { readonly exportRateLimitPerMinute: number };  // PAYROLL_EXPORT_RATE_LIMIT, default 10 (added in M5)
}

function loadConfig(env?: NodeJS.ProcessEnv): AppConfig;    // defaults to process.env; throws ConfigError listing every problem
class ConfigError extends Error { readonly issues: readonly string[] }
```

**Validation rules.** Every violation is reported, not only the first one.

| # | Rule |
|---|---|
| V1 | `SESSION_SECRET` is present and at least 32 characters long. There is no default in any environment. |
| V2 | `AUTH_MODE=dev-stub` is rejected when `NODE_ENV=production`. |
| V3 | `AUTH_MODE=oidc` is rejected with "not implemented" until E2 is built (fail closed). |
| V4–V6 | *Withdrawn with the dual-write flags (ADR-0007).* |
| V7 | A URL is present for `DB_DIALECT`. A URL for the other dialect is ignored. |
| V8 | Every entry of `APP_ORIGIN` parses as an `http(s)` origin, with no path. |
| V10 | `MYSQL_URL` accepts no query parameter other than `allowPublicKeyRetrieval`: mysql2 would let URL parameters override driver options such as `multipleStatements` (added after review 2). Database URLs are checked with `URL.canParse`, so a malformed URL is a `ConfigError` that never echoes the URL or its password. |
| V11 | *Removed: it rejected the deleted migration flags at runtime, which ADR-0007 lists as a rejected alternative (ADR-0007 amendment).* |
| V9 | With `NODE_ENV=production`, `MYSQL_URL` must not enable `allowPublicKeyRetrieval` (added in M4: MySQL 8.4 `caching_sha2_password` needs the server's RSA key without TLS; production uses TLS). |
| V12 | `DB_DIALECT=postgres` is rejected when `NODE_ENV=production`: PostgreSQL stays only as test evidence that the port is clean (ADR-0007 amendment). |

**Logging the config.** At startup, the process logs the effective settings (`db.dialect`, `db.host`, `auth.mode`, origins). Secrets and URLs are never logged. URLs are reduced to host and port.

**Access.** Only `src/config/` reads `process.env`: `loadConfig(env = process.env)` defaults to it, and `src/main.ts` calls `loadConfig()` once. Everything else receives `AppConfig`, or a slice of it, through its constructor. A lint rule bans `process.env` outside `src/config/**`.

## 3. Success Criteria

- [x] **AC-002.1** Unit tests cover the active rules V1–V3 and V7–V10. Each invalid input yields a `ConfigError` whose `issues` name the offending variable, and several invalid inputs are all reported at once.
- [x] **AC-002.2** No source file outside `src/config/` references `process.env`. Lint enforces this (`no-restricted-properties`; verified with a probe file). Tested in `test/unit/tooling/repository-layout.test.ts`.
- [x] **AC-002.3** `DB_DIALECT` defaults to MySQL and accepts PostgreSQL (ADR-0007). *(The clause that rejected the removed migration flags with V11 was removed with V11.)*
- [x] **AC-002.4** A startup log snapshot contains the flag values, and contains no secret, password or full URL (asserted with a redaction test).

## 4. Next Immediate Step

Write the zod schema for `AppConfig` together with its table-driven unit tests for V1–V8.

# SPEC-003: HTTP platform: middleware chain, errors, logging, health

- **Status:** Implemented
- **Milestone:** M3
- **Covers:** S7, S8, S9, S10, S11, S13, E4 (logging and health part)
- **Depends on:** SPEC-002

## 1. Context & Objective

Several prototype issues come from the HTTP layer:
- it serves the project folder (S7);
- it leaks SQL and stack traces in error responses (S8);
- it logs salaries (S9);
- it allows any CORS origin (S10);
- a single bad request crashes it (S11);
- it sets no security headers or limits (S13).

This increment builds the Express 5 application factory with a fixed middleware order, one error contract, structured logs with redaction, and health endpoints. Modules plug their routers into this factory later.

## 2. Contracts / Interface

```ts
// src/app.ts: composition root, no listen()
function createApp(deps: AppDeps): express.Express;
interface AppDeps { config: AppConfig; logger: Logger; modules: readonly ModuleRouter[]; health: HealthCheck[] }
interface ModuleRouter { readonly basePath: `/api/${string}`; readonly router: express.Router }
interface HealthCheck { readonly name: string; readonly critical: boolean; check(): Promise<'up' | 'down'> }

// src/main.ts: listen + graceful shutdown (SIGTERM/SIGINT: stop accepting, drain ≤ 10 s, close pools)
```

**Routing is case-sensitive** (`app.set('case sensitive routing', true)`), and the write guards compare lower-cased paths, so `/API/...` can bypass neither the guards nor the routes (review 2).

**Middleware order** (global). Requests are identified and logged first, and cheap rejections happen before any body is parsed:
1. `requestId`: reuses `X-Request-Id` if it matches `^[A-Za-z0-9-]{8,64}$`, otherwise generates a UUIDv7. Echoed back in the response header.
2. `httpLogger`: one line per request, with the **route template** (mount path + route) and never the raw URL. This is our own small middleware on pino. pino-http's default serializers would log URLs and headers.
3. `helmet`, with `contentSecurityPolicy: { useDefaults: false, directives }`, so helmet adds nothing to our policy. That matters because its default `upgrade-insecure-requests` breaks `http://localhost`. The exact header is `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`. HSTS is sent only when `NODE_ENV=production`.
4. CORS: only the configured origins (`APP_ORIGIN` list). Preflights from other origins get 403.
5. `originCheck`: on non-GET `/api/**` requests, `Origin` must be one of the `APP_ORIGIN` origins, otherwise 403 `FORBIDDEN`. A missing `Origin` is rejected too.
6. `jsonOnly`: an API write with a non-JSON body gets 415. Writes without a body pass.
7. `express.json({ limit: '10kb' })`.
8. Static files: `express.static('public')` only. No directory listing, no dotfiles.
9. Health routes, then module routers.
10. `notFound`, then `errorHandler`.

**Error mapping.** `src/shared/errors.ts` defines `AppError(code, httpStatus, message, details?)`.

| Code | HTTP | Raised for |
|---|---|---|
| `VALIDATION_FAILED` | 400 | zod failure, malformed JSON. `details` lists field paths, never values. |
| `PAYLOAD_TOO_LARGE` | 413 | JSON body over 10 kB |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | API write with a non-JSON body |
| `UNAUTHENTICATED` | 401 | Missing or invalid session |
| `FORBIDDEN` | 403 | Role not allowed, or bad Origin |
| `NOT_FOUND` | 404 | Unknown route, or a resource outside the caller's scope (BR4) |
| `VERSION_CONFLICT`, `ALREADY_APPROVED`, `CYCLE_CLOSED` | 409 | See SPEC-008 and SPEC-009 |
| `BONUS_EXCEEDS_SALARY_CAP`, `TEAM_BUDGET_EXCEEDED` | 422 | BR1, BR2 |
| `RATE_LIMITED` | 429 | express-rate-limit |
| `INTERNAL` | 500 | Anything else. The real error is logged with `requestId` through the `err` serializer. |

Other client errors raised by Express or body-parser (`status` 4xx: unsupported charset or encoding, malformed percent-encoding) map to 400, 404, 413 or 415, never 500.

**Logging** (`src/shared/logger.ts`, pino, JSON to stdout):
- Base fields: `service`, `env`, `requestId`, `userId` (when authenticated), `route` (the template, e.g. `/api/allocations/:id`, never the raw URL), `status`, `durationMs`.
- Redaction (`[REDACTED]`). pino paths match one level only (`*.x` does not match a top-level `x`, nor `a.b.x`). The path list is therefore **generated** from a key list, at depths 0, 1 and 2 (`x`, `*.x`, `*.*.x`). Depth 2 covers `err.details.<key>`. Keys: `amount`, `oldAmount`, `newAmount`, `baseSalary`, `base_salary`, `salary`, `budget`, `justification`, `oldJustification`, `newJustification`, `password`, `secret`, `token`, `cookie`, `authorization`, `set-cookie`.
- **Errors are logged only under the `err` key.** Its serializer keeps type, code, constraint and stack frames of driver errors, and drops what mysql2 (`sql`, `sqlMessage`, `message`) and pg (`detail`, `where`) attach: the failing SQL with values, or the failing row. Tested with real failing writes on both databases (`test/integration/db/errors.test.ts`).
- Rule: request and response bodies and DB rows are never logged.

**Health:**
- `GET /healthz` returns 200 `{status:'up'}` while the process is alive. It checks no dependencies.
- `GET /readyz` returns 200 if every `critical` check is up, otherwise 503: `{ status, checks: { [name]: 'up'|'down' }, flags: { dialect } }`. The database check is critical; checks can also be registered as non-critical.

## 3. Success Criteria

- [x] **AC-003.1** `GET /server.txt`, `/package.json`, `/.env` and `/src/main.ts` return 404. `GET /` serves `public/index.html` with `X-Content-Type-Options: nosniff`, and a `Content-Security-Policy` header **exactly equal** to the policy above, with no `upgrade-insecure-requests`.
- [x] **AC-003.2** A handler that throws, or returns a rejected promise, yields a 500 `ErrorBody` with `code: 'INTERNAL'` and a `requestId`. There is no `stack`, `sql` or driver message in the body, and the process keeps running (S11 regression).
- [x] **AC-003.3** Confidential values appear only as `[REDACTED]` in captured log output, for each of these shapes:
  - top-level `{ amount, justification }`;
  - nested one and two levels deep;
  - `err.details.amount`;
  - history-shaped `{ oldAmount, newAmount }`.
- [x] **AC-003.4** A cross-origin `POST` (wrong `Origin`) and a CORS preflight from another origin are both rejected. A JSON body over 10 kB returns 413.
- [x] **AC-003.5** `/readyz` returns 503 when a critical check (the database) is down and 200 when only a non-critical check is down. `/healthz` stays 200 in both cases.

## 4. Next Immediate Step

Implement `AppError` and `errorHandler` first, with tests for AC-003.2, then add the middlewares in the order listed above.

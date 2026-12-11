# Findings: original prototype

This file records the review of the original prototype as imported in the baseline commit (`chore: import original prototype as baseline`).

Line references point to that commit:
- references without a file name are to `server.txt`;
- other files are named explicitly.

**Verified** means the behaviour was reproduced locally. Every other finding was confirmed by reading the code.

Each finding has a **status**:
- `open`: not addressed yet;
- `fixed`: addressed, with a link to the change and to the test that proves it;
- `accepted`: deliberately left as is, with the reason.

The status column is updated as work lands. The README summarises this file. Known gaps that are not prototype findings, such as the dev-stub login, are listed in the README under [What remains](../../README.md#what-remains-and-why).

Rule IDs (`BR*`) refer to [`../requirements.md`](../requirements.md).

## Severity scale

| Severity | Meaning for this application |
|---|---|
| Critical | Anyone who can reach the app can read or change salary or bonus data, or approve bonuses. |
| High | Confidential data or approval rights are exposed under realistic conditions. |
| Medium | Information leak, availability problem or payroll integrity issue. |
| Low | Hardening or hygiene gap. |

## Security (S)

| ID | Severity | Finding | Location | Breaks | Status | Planned fix |
|---|---|---|---|---|---|---|
| S1 | Critical | **Identity comes from the client.** Role and email are read from the `X-Role` and `X-User-Email` headers. Any caller can send `X-Role: people`. | :23-28, `index.html`:48-51 | BR4, BR5, BR6 | fixed (M5, SPEC-006): identity only from a signed, revocable session; spoofed headers get 401 on every protected endpoint (AC-006.1) | Server-side users and roles; signed session ([ADR-0003](../adr/0003-auth-stub-and-oidc.md)) |
| S2 | Critical | **Unauthenticated SQL injection.** The `search` query parameter and the `X-User-Email` header are interpolated into SQL. With no bind parameters, `pg` uses the simple query protocol, which also runs **stacked statements**. A second injection is in approve, through `WHERE id = ${req.params.id}`. | :62-70, :143 | all | fixed (M4–M5): parameterized Kysely queries only (lint-enforced in modules, AC-005.4); injection payloads tested in search (AC-007.2, AC-010.5), approve path (AC-009.3), login and export cycle | Typed, parameterised queries only ([ADR-0006](../adr/0006-tech-stack.md)); injection payloads in tests |
| S3 | Critical | **Missing authorization.** `GET /api/employees/:id`, `GET /api/teams` and `GET /api/teams/:id/budget` need no identity at all. `POST /api/allocations` never checks that the employee belongs to the caller's team. | :34-56, :82-85, :87-134 | BR4, BR6 | fixed (M5): every endpoint authenticated; scoping in services, out of scope → 404 (AC-007.4, AC-008.4, AC-010.1, AC-010.4) | Authentication on every route; authorization policy in services |
| S4 | High | **Stored XSS.** Name, title, rating, justification and team name are concatenated into `innerHTML`. The `value` attribute only escapes `"`. The seed data already contains HTML (`<b>…</b>` in a justification). A manager's justification can run script in the People team's browser, and from there approve bonuses or exfiltrate data. | `index.html`:68, :78-93; `setup.sql`:55 | BR5, BR6 | fixed (M7, SPEC-015): untrusted values reach the page only via `textContent` and form values; no inline code; strict CSP; lint bans HTML sinks in `public/`. Unit tests with `<img onerror>` payloads (AC-015.1); browser check by hand: the seeded `<b>` and a stored `<img onerror>` justification render as text, with no CSP violations | Render with `textContent`; no inline JS; strict CSP |
| S5 | High | **Shared static key for approval and payroll export.** The key is guessable, has a hardcoded fallback, and travels in the **query string**, so it ends up in logs, history and email links. Approval is a **GET** that changes state, so it is exposed to CSRF and to link prefetchers. | :20, :137-150 | BR5, BR6 | fixed (M5): shared key removed; approve is POST with role check and expectedVersion; the GET link returns 404 (AC-009.1, `S5: the GET approval link …`, AC-011.3) | Remove the key; `POST` with role check, Origin check and SameSite cookie |
| S6 | High | **Secrets in source.** The prototype's `.env` contains the database password and the shared key. It is not committed here. The **same values are hardcoded as fallbacks** in the code, so they must be treated as compromised. | `.env` (not committed), :15, :20 | — | fixed (M3, SPEC-002): validated config without fallbacks; process stops on a missing or short secret (AC-002.1 V1); `.env` never committed. gitleaks scans the full history in CI and in `ci:local`; a committed fake AWS key was shown to fail it (AC-017.3) | Validated config with no fallbacks; `.env.example`; secret scanning in CI |
| S7 | High | **The whole project folder is served as static files** (`express.static(__dirname)`): source code, `setup.sql`, `package.json`, `README.txt`. **Verified**: `/server.txt` returns 200. `/.env` returns 404 only because of the dotfiles default, and the source already contains the same credentials. | :11 | BR6 | fixed (M3, SPEC-003): only `public/` is served (AC-003.1 tests `/server.txt`, `/.env`, `/package.json`, `/src/main.ts`, `/legacy/*`) | Serve `public/` only |
| S8 | Medium | **Error responses leak internals**: `err.message`, the full SQL text (`sql`) and `err.stack`. | :54, :78, :132 | — | fixed (M3, SPEC-003): one error contract, generic 500 body (AC-003.2) | Central error handler returning generic messages |
| S9 | Medium | **Salaries are written to logs.** `console.log('loaded employees', result.rows)` logs every salary and bonus. | :75 | BR6 | fixed (M3; completed after review 2): rows are never logged; key-based redaction at depths 0–2 (AC-003.3); the `err` serializer drops driver-attached SQL and row values, proven with real failing writes on MySQL and PostgreSQL (`test/integration/db/errors.test.ts`). Review 2 had shown that the M3 version still leaked full SQL with values | Structured logger with redaction; never log rows |
| S10 | Medium | **CORS allows any origin** (`cors()` with defaults). | :9 | BR6 | fixed (M3, SPEC-003): configured origins only; foreign preflights and writes get 403 (AC-003.4). Review 2 found that `/API/...` bypassed the guards; routing is now case-sensitive and guards compare lower-cased paths (tested) | Same-origin only |
| S11 | Medium | **A single request crashes the server.** Async handlers have no error handling, for example `GET /api/employees/abc` (a PG cast error). The resulting unhandled promise rejection terminates Node ≥ 15. **Verified** with Express 4 on Node 24. | :34-37, :82-85, :137-161 | availability | fixed (M3, SPEC-003): Express 5 + central error handler; regression test proves the process keeps serving (AC-003.2) | Express 5 async error propagation; central handler |
| S12 | Medium | **Unsafe payroll CSV.** Fields are not quoted, so a comma in a name shifts columns. Values starting with `=`, `+`, `-` or `@` allow formula injection. **Pending** bonuses are exported together with approved ones. | :149-161 | D4, payroll integrity | fixed (M5, SPEC-011): approved-only, RFC 4180 quoting, formula neutralization, audited (AC-011.1..4, `S12: names that look like formulas …`) | RFC 4180 quoting, formula neutralisation, approved rows only, audited export |
| S13 | Low | No security headers, no rate limiting, no explicit body-size limit. Dependencies are unpinned (`"*"`, `"latest"`) and there is no lockfile, which is a supply-chain risk. | `package.json` | — | fixed (M2–M5): security headers, 10 kB body limit, pinned deps and lockfile; rate limits on login (per IP) and payroll export (per user), tested. Dependabot (npm, actions, Dockerfile, Compose), `npm audit --omit=dev --audit-level=high`, and Trivy on the repository and on the runtime image run in CI (M8, SPEC-017). The runtime image no longer ships npm, which carried HIGH CVEs in its bundled `tar`. `npm audit --omit=dev`: 0 issues; 8 moderate advisories in dev-only test tooling (testcontainers → archiver → glob/minimatch), accepted for tests | helmet, rate limits, lockfile + pinned versions, Dependabot |

## Correctness (C)

| ID | Finding | Location | Breaks | Status |
|---|---|---|---|---|
| C1 | **The budget check concatenates strings.** `pg` returns `NUMERIC` and `SUM(NUMERIC)` as strings, so `used + amount` evaluates to text like `"24000.0012000"`, which is then compared **lexicographically** with `"30000.00"`. **Verified** with the seed data: Payments has used 24,000 of 30,000, and a 12,000 bonus for another member is **accepted** (36,000 in total). Valid saves can also be wrongly rejected: `"9000.00" + 100 > "40000.00"` is `true`. Note: `mysql2` also returns `DECIMAL` as strings, so a naive port keeps this bug. | :114-115 | BR2 | fixed (M5): integer-cents rules; regression `AC-008.2 / C1` on both databases |
| C2 | **Race condition on the budget.** Check and write are not in one transaction, and no row is locked. Two concurrent saves can both pass and together exceed the budget. | :106-129 | BR2 | fixed (M5): budget row lock + READ COMMITTED; `AC-008.3 / C2` (20 concurrent rounds), proven to fail without the lock |
| C3 | **No input validation on `amount`.** Negative amounts are accepted. A negative bonus also *frees* budget for others. `NaN`, strings and `null` pass the 15% check, because comparisons with `NaN` are false. They then either fail in the database (500) or are stored. | :89-104 | BR1, BR3 | fixed (M5): canonical money parsing; `AC-008.1 / BR3 / C3` |
| C4 | **Money in floating point.** The limit is computed as `salary * 0.15` with floats. This is correct for the seed salaries (checked), but fragile in general. | :102 | BR1 | fixed (M5): BR1 as `amount*100 <= salary*15` in integer cents; boundary unit tests |
| C5 | **Approve skips basic checks.** It does not check that the allocation exists or is `pending`, and returns "Approved!" for unknown IDs. A reviewer can also approve a value that changed after they looked at it. | :137-146 | BR5, D6 | fixed (M5): approve checks existence, status and version; `AC-009.3 / C5 / S2`, `AC-009.2 / D6` |
| C6 | **Edits leave no trace.** `created_by` keeps the first author, and later edits overwrite the row silently. Who changed what, and when, is lost. | :119-129 | E1 | fixed (M5): append-only `allocation_history` in the same transaction; `AC-008.5`, `AC-010.4` |
| C7 | **Frontend issues.** The search term is not URL-encoded, so `&`, `#` and `%` break it. Every keystroke sends a request, plus one budget request per team. | `index.html`:57-73 | — | fixed (M5 + M7): one review-sheet request; search encoded with `URLSearchParams`, debounced by 300 ms, stale responses aborted (AC-015.3, AC-010.5) |

## Portability and maintainability (P)

| ID | Finding | Status |
|---|---|---|
| P1 | `npm start` fails: `package.json` points to `server.js`, but the file is `server.txt`. | fixed (M2, SPEC-001): TypeScript build to `dist/`; `npm start` and the Docker image run `dist/main.js`, verified by the Compose smoke run |
| P2 | Setup only works on Replit ("paste `setup.sql` into the Database tab"). There is no reproducible local setup. | fixed (M4, SPEC-004): `docker compose up` migrates and seeds MySQL from the image; re-runs are no-ops |
| P3 | No tests (the `test` script exits with an error), no linting, no lockfile, no CI. | fixed (M2 + M8, SPEC-017): lockfile, pinned dependencies, lint, format and tests in M2; the CI workflow in M8 runs them, plus integration on both databases, a Compose smoke test and scans (`npm run ci:local` mirrors it; AC-017.1, AC-017.4) |
| P4 | Routes, SQL, business rules and configuration all live in one file. The cycle (`'2026'`) is hardcoded. | fixed (M2–M5): layered modules with lint-enforced boundaries (ADR-0001), validated config (SPEC-002), cycles as data (`cycles` table, SPEC-004) |
| P5 | No health endpoint, no graceful shutdown, no structured logging. | fixed (M3, SPEC-003): `/healthz`, `/readyz`, SIGTERM drain, pino JSON logs |
| P6 | PostgreSQL-only SQL: `SERIAL`, `ILIKE`, `FILTER`, `ON CONFLICT`, `RETURNING`, `$n` placeholders, `TIMESTAMPTZ`. See the [port map](../migration/port-map.md). | fixed (M4, SPEC-004/005): paired migrations for both dialects, schema parity and behaviour tests on real MySQL 8.4 and PostgreSQL 16 |

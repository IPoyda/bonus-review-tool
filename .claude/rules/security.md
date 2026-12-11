---
paths:
  - "src/**/*.ts"
  - "public/**"
---

# Security rules (salary data)

This application stores salaries and bonuses. Treat every value of `baseSalary`, `amount`, `budget` and `justification` as confidential (BR6).

- **Identity** comes only from `req.principal`, which `authenticate` sets (SPEC-006). Never read a role or email from headers, query strings or bodies. `X-Role`, `X-User-Email` and `?key=` are prototype vulnerabilities (S1, S5), not features.
- **Authorization** is decided in services:
  - get the scope with `scopeFor(principal, org)`;
  - a resource outside that scope is reported as `NotFound` (404);
  - a role that is not allowed is reported as `Forbidden` (403).
- **SQL** goes through Kysely builders, or through the `sql` tag with bound values. `sql.raw`, `sql.lit` and template-built SQL strings are forbidden outside `src/db/`.
- **Errors** are `AppError`s with a code from the shared catalogue (`docs/specs/README.md`). Never put a driver message, SQL, stack trace or row value into an error body.
- **Errors are logged under the `err` key only** (`logger.error({ err }, …)`), so the error serializer strips driver-attached SQL and row values. Never log `error.message` of a database error yourself.
- **Logging and metrics:**
  - Log IDs (`allocationId`, `employeeId`, `userId`), never values.
  - Do not pass whole rows, DTOs or request bodies to the logger.
  - Metric labels must never hold IDs, names or amounts.
- **Secrets** come from `AppConfig` only. Never add a default value for a secret, and never print config URLs in full.
- **HTTP:**
  - state changes use `POST`/`PUT` with JSON bodies;
  - responses that carry confidential data set `Cache-Control: no-store`;
  - static files come only from `public/`.
- **When you fix a finding** (S\*, C\*), add a regression test named after it, and update its status in `docs/security/findings.md`.

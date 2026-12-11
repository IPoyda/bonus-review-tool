# ADR-0006: Tech stack

- **Status:** Accepted
- **Date:** 2026-12-10

## Context

We are hardening a JavaScript prototype for salary data. The stack must:
- make the prototype's defect classes hard to write again: SQL injection, unhandled async errors, unvalidated input;
- work identically on PostgreSQL and MySQL (ADR-0002);
- be easy for another engineer, and for AI assistants, to work with.

## Decision

| Concern | Choice | Why |
|---|---|---|
| Language | **TypeScript**, `strict` + `noUncheckedIndexedAccess` | Types catch the kind of mistakes behind C1 (mixing strings and numbers) at compile time. |
| Runtime | **Node.js 24 LTS** | Current LTS, the same as local tooling. |
| HTTP | **Express 5** | Same mental model as the prototype. Rejected promises from async handlers reach the error handler natively, which closes the S11 class. |
| Validation | **zod** | One schema both validates config and request bodies at runtime and produces the TypeScript type. |
| Data access | **Kysely** with the `pg` and `mysql2` drivers | Typed query builder that is parameterised by construction (S2), with dialect adapters for both databases. Raw SQL is still possible for dialect-specific statements, through Kysely's tagged `sql` template, which also binds parameters. |
| Migrations | **Plain SQL files, one folder per dialect** (`migrations/postgres`, `migrations/mysql`), applied by a small in-repo runner (checksums + lock table) | Reviewers see the exact DDL for each database. The runner refuses to run when an applied file's checksum has changed, so applied migrations are immutable. |
| Security middleware | **helmet** (CSP and other headers), **express-rate-limit** | Standard, well-maintained. |
| Logging | **pino** with redaction paths | Structured JSON logs. Fields such as salary, amount and justification are redacted (S9, E4). |
| Metrics | **prom-client** | `/metrics` in Prometheus format (E4). |
| Tests | **Vitest** + **supertest** + **Testcontainers** (MySQL 8.4, PostgreSQL 16) | Fast unit tests, HTTP-level end-to-end tests, and real databases for integration tests (R5) with no shared local state. |
| Lint and format | **ESLint** (typescript-eslint + a boundaries plugin) + **Prettier** | The boundaries plugin enforces module public APIs (ADR-0001). |
| CI | **GitHub Actions** | Lint, typecheck, unit tests; integration tests on a dialect matrix; `npm audit`; gitleaks; Docker build + Trivy scan of the filesystem and the image. Dependabot for updates. |
| Container | Multi-stage **Dockerfile**, non-root user, `HEALTHCHECK` | Small attack surface. |

All dependency versions are pinned through `package-lock.json`, and `npm ci` is used in CI and Docker.

## Consequences

- There is a build step (`tsc`). The Docker image runs the compiled JavaScript only.
- Kysely's types depend on a hand-written database interface that must match the migrations. The schema parity test (ADR-0002) and the repository contract tests catch drift.
- Testcontainers needs Docker wherever integration tests run. Docker is already required by the deliverable.

## Alternatives considered

- **Prisma or TypeORM.** Heavier ORMs. Prisma's generated migrations are per-provider and hide the DDL. Both also add abstraction we would fight for dialect-specific locking (`SELECT … FOR UPDATE`).
- **Knex.** Similar portability to Kysely, but weaker typing.
- **Raw `pg` and `mysql2` with hand-written SQL for each dialect.** Maximum transparency, but double the query code and no compile-time checks. Kysely keeps raw SQL available where it is needed.
- **NestJS or Fastify.** Viable, but a larger departure from the prototype than the assignment calls for.

## Addendum: version pins at implementation (M2, 2026-12-10)

These pins do not change the decision. They record why the toolchain is not on the newest majors:

- **TypeScript 6.0.x, not 7.x.** typescript-eslint 8.x supports TypeScript `>=4.8.4 <6.1.0` (its peer dependency range). Type-aware lint rules matter more here than the speed of the native TypeScript 7 compiler. Upgrade when typescript-eslint supports 7.
- **ESLint 9.x (the maintenance line), not 10.x.** `eslint-import-resolver-typescript`, which `eslint-plugin-boundaries` uses to resolve NodeNext `.js` specifiers to `.ts` files, has an optional peer on `eslint-plugin-import`, and that plugin does not accept ESLint 10. npm 11 rejects the combination.
- **eslint-plugin-boundaries 7.x** uses the single `boundaries/dependencies` rule. The older `entry-point` rule and the `mode` option are deprecated, so they are not used.

## Amendment (2026-12-11)

Two rows of the decision table no longer match the code. Neither changes the stack.

- **Metrics:** prom-client was never added. The `/metrics` endpoint was withdrawn with SPEC-016 ([ADR-0007](0007-direct-mysql-cutover.md)). Structured logs and the health checks cover E4.
- **CI:** integration tests do not run in a per-database matrix. One run starts both MySQL and PostgreSQL, because the schema parity test needs both databases at once, and a matrix could drop MySQL silently ([SPEC-017](../specs/SPEC-017-ci-and-supply-chain.md)).

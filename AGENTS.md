# AGENTS.md

These instructions are for anyone changing this repository, human or AI agent (Claude Code, Codex, Cursor, Copilot). Read them before you change anything.

## What this is

The **Bonus Review Tool**. Managers enter yearly bonuses for their team, and the People team approves them and exports them for payroll. It handles **salaries and bonuses, which are confidential data**.

The tool started as an unreviewed prototype. This repository hardens it into a modular TypeScript/Express 5 monolith. It runs on MySQL. The code stays dialect-neutral, and the integration suite also runs on PostgreSQL as evidence that the port is clean ([ADR-0007](docs/adr/0007-direct-mysql-cutover.md)).

**Status:** milestones and their progress are in [`docs/plan.md` §7](docs/plan.md#7-milestones-each-is-a-reviewable-set-of-commits). The original prototype is kept read-only in `legacy/` as a review baseline.

## Where the truth lives

| Question | Source |
|---|---|
| What must the system do? Business rules `BR1–BR6`, decisions `D1–D6` | [`docs/requirements.md`](docs/requirements.md) |
| What exactly does this increment build? | [`docs/specs/`](docs/specs/): one spec per PR |
| Why is it built this way? | [`docs/adr/`](docs/adr/) |
| How do the parts fit together? | [`docs/architecture.md`](docs/architecture.md) |
| What was wrong with the prototype, and what is fixed? | [`docs/security/findings.md`](docs/security/findings.md) |
| How do PostgreSQL and MySQL differ for us? | [`docs/migration/port-map.md`](docs/migration/port-map.md) |

When these sources disagree with the code, **stop and ask**. Do not silently pick one.

## Workflow (spec-driven, test-first)

1. **Find the spec** that covers the change. If none exists, write one first (skill `new-spec`). Get it to `Approved` before writing code.
2. **Write failing tests** named after the criteria, e.g. `it('AC-008.2 / BR2: rejects a save that exceeds the team budget', …)`.
3. **Implement** the smallest change that makes them pass, within the module and layer rules below.
4. **Update the docs in the same commit:**
   - spec status;
   - finding status (`open` → `fixed`, with the test name);
   - the ADR, if a decision changed;
   - [`docs/ai/ai-usage.md`](docs/ai/ai-usage.md), if AI produced a significant part of the change.
5. **Verify** with the commands below. Report the actual output. Never claim something passes without having run it.

## Commands

Scripts are defined in `package.json` (SPEC-001). Every CI job has a local equivalent (SPEC-017).

| Command | Purpose |
|---|---|
| `npm run check` | typecheck + lint + format check + unit tests with the model coverage threshold (run before every commit) |
| `npm run test:integration` | Repository contract tests against **MySQL and PostgreSQL** (Docker required) |
| `npm run test:e2e` | Smoke test against a running Compose stack (`E2E_BASE_URL`, `E2E_DIALECT`) |
| `npm run ci:local` | Every CI job in sequence: check, integration, Compose smoke on MySQL, audit, gitleaks, Trivy, actionlint, image scan |
| `docker compose up` | App on `127.0.0.1:3000` + seeded MySQL |
| `docker compose run --rm migrate` | Apply migrations and seeds to the Compose MySQL (`npm run db:migrate -- --dialect mysql --seed` works against a database reachable from the host) |

## Architecture rules

Details are in [`docs/architecture.md`](docs/architecture.md) and [ADR-0001](docs/adr/0001-modular-monolith.md).

- **Modules:** `auth`, `organization`, `bonus`, `payroll`, `health` live in `src/modules/<name>/`. Cross-cutting code lives in `src/config`, `src/db`, `src/middlewares` and `src/shared`.
- **Imports between modules go only through `index.ts`.** Never import another module's `services/`, `repositories/` or `model/`.
- **Each module owns its tables.** No cross-module SQL joins. Compose data in services, through ports.
  - No cross-module foreign keys, except the three from `bonus` into `organization` listed in the [ADR-0001 amendment](docs/adr/0001-modular-monolith.md#amendment-2026-12-11-foreign-keys-from-bonus-into-organization). They guard writes made outside the application. Services still check references through their ports, and never rely on these keys.
- **Layers:** `routes → controllers → services → model`; `services → repositories` through interfaces.
  - Controllers do HTTP and DTO work only.
  - Services do authorization, rules and transactions.
  - `model/` is pure (no I/O).
- **Services and controllers are factory functions that return a named, exported interface**, e.g. `createAllocationService(deps): AllocationService`. No classes, no DI container, no `ReturnType<typeof create…>`. Lint enforces it ([ADR-0008](docs/adr/0008-factories-with-named-interfaces.md)).
- **`shared/` holds no business logic.**

## Security rules (non-negotiable)

1. **Identity is server-side only.** Never read a role or user from headers, query strings or the request body. Use `req.principal` from `authenticate`.
2. **Authorize in services**, on every use case, using the `Principal`:
   - managers act only on their own teams (BR4);
   - only `people` approve (BR5) and export;
   - a resource outside the caller's scope is reported as **404**, not 403.
3. **Use only parameterised SQL**, through Kysely. Do not use `sql.raw`, `sql.lit` or string-built SQL in modules.
4. **Never log, return in errors, or put into metrics:** salary, bonus amount, budget, justification, session cookies, secrets. Log IDs instead.
5. **No secrets in code or git.** Configuration comes from validated env (`src/config`), with no fallbacks for secrets. Never read or print `.env` files.
6. **Frontend:** untrusted data goes into `textContent` only. No `innerHTML`, no inline scripts or handlers (strict CSP).
7. **State changes use `POST`/`PUT` with JSON**, and pass the Origin check. No `GET` endpoint has side effects.

## Data rules

- **Money:** `Money` (integer cents) in code; `DECIMAL(12,2)` in the database. Conversion happens only in `src/db/mappers.ts` ([ADR-0004](docs/adr/0004-money-as-integer-cents.md)). Never do arithmetic on values that came from a driver.
- **IDs and time:** UUIDv7 and UTC timestamps truncated to milliseconds, both generated by the application ([ADR-0005](docs/adr/0005-uuidv7-identifiers.md)). No database defaults (for any column) and no auto-increment. Read an ID from a request only with `parseUuid` (`src/shared/ids.ts`): MySQL compares IDs byte by byte, PostgreSQL ignores case (AC-005.5).
- **Writes:** only inside `UnitOfWork.run` (READ COMMITTED). There are no DB upserts: SELECT, then INSERT or UPDATE by id. Read-then-write rules (BR2) lock the budget row with `forUpdate()`.
- **Migrations:**
  - Always paired: the same number and meaning in `migrations/postgres/` and `migrations/mysql/` (skill `add-migration`).
  - **Applied migrations are immutable.** Add a new one instead of editing an old one.
- **Dialect differences** live only in `src/db/dialect.ts` and are listed in the port map.

## Testing rules

- Test names carry the IDs they prove: `AC-xxx.y`, plus `BR*`, `D*` and finding IDs.
- Repository and rule behaviour is tested on **both** databases (`describeOnBothDialects`). Do not mock the database in integration tests.
- Every fixed finding gets a regression test that would fail on the prototype's behaviour.
- Business rules get boundary tests: exactly at the limit, one cent over, zero, negative, malformed.

## Code style

- **Comments are rare and say why.** Names, types and tests say what the code does; the larger reasons live in specs, ADRs and commit messages. A comment is welcome in two cases only:
  - next to a variable or constant whose meaning or unit is not obvious from its name and type;
  - at a non-obvious decision: a database behaviour, a security constraint, a workaround, an ordering that matters.

  It says why, in one or two lines, and never restates the code. Commented-out code is not allowed.
- **Tool directives** are always fine: shebangs, `// @ts-check`, `// @ts-expect-error <reason>`, `eslint-disable…` with the reason after `--`, `prettier-ignore`, coverage ignores, `// @vitest-environment …`.
- **JSDoc in `public/*.js`** is for types (`checkJs` type-checks it): `@type`, `@typedef`, `@property`, `@param`, `@returns`, `@template`, `@callback`.
- **Braces always.** Every `if`, `else`, `for`, `while` and `do` body is a block, even a single statement. ESLint enforces it for every linted file (`curly: ['error', 'all']`, placed after `eslint-config-prettier`, which turns `curly` off).

## Definition of Done

- [ ] The spec's acceptance criteria are met and proven by named tests. The spec status is updated.
- [ ] `npm run check` and the relevant integration and e2e suites pass, and their output has been read.
- [ ] No rule above is broken, and no salary-class data appears in logs, errors or metrics.
- [ ] Docs are updated in the same commit: findings, spec, ADR, README, AI-usage log.
- [ ] Conventional Commit message that names the spec, e.g. `feat(bonus): save allocation with budget lock (SPEC-008)`.

## Working with AI agents here

- AI output is a draft. Verify it against the spec and tests, and record significant AI contributions and how they were checked in [`docs/ai/ai-usage.md`](docs/ai/ai-usage.md).
- Claude Code specifics (rules, subagents, skills, hooks) are in [`CLAUDE.md`](CLAUDE.md) and [`.claude/`](.claude/). Other tools should follow this file.

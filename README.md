# Bonus Review Tool

[![CI](https://github.com/IPoyda/bonus-review-tool/actions/workflows/ci.yml/badge.svg)](https://github.com/IPoyda/bonus-review-tool/actions/workflows/ci.yml)

Managers enter yearly bonuses for their team. The People team approves them and exports them for payroll. The tool handles **salaries and bonuses**, which are confidential.

This repository hardens an AI-built prototype that worked but had never been reviewed (Node/Express + PostgreSQL, one server file and one HTML page). It now runs on **MySQL** and starts with one `docker compose up`. Tests on real databases prove the business rules. The security problems that mattered are fixed, and the ones left are listed with reasons. The prototype is the first commit (`chore: import original prototype as baseline`) and stays unchanged in [`legacy/`](legacy/), so every change reads as a diff against it.

## Start here

1. [Run it](#run-it) and follow the three-step walkthrough on the seed data.
2. [Issues found](#issues-found-and-what-happened-to-them): each fix names the test that proves it.
3. [Decisions](#decisions-and-assumptions): MySQL directly, a stubbed login with OIDC for production, money in integer cents.
4. [My role as lead](#my-role-as-lead-and-what-i-delegated-to-ai): what I decided, and how the AI work was directed and checked.
5. The evidence: [findings](docs/security/findings.md), [rule → test map](docs/domain/business-rules.md), [ADRs](docs/adr/), [AI usage log](docs/ai/ai-usage.md). The [docs index](docs/README.md) lists every document and decodes the IDs in test names (`BR2`, `S1`, `AC-008.3`).
6. To change the code: [`AGENTS.md`](AGENTS.md) (rules for humans and AI agents) and [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Run it

Requirements: Docker with Compose v2.3.0 or later (the file uses the top-level `name` element, which v2.2 rejects). Node.js 24 is needed only for the tests.

```bash
docker compose up                 # MySQL, then migrations and seeds, then the app → http://localhost:3000
APP_PORT=8080 docker compose up   # if port 3000 is taken
```

Open <http://localhost:3000> and pick a user. Login is a development stub (see [Decisions](#decisions-and-assumptions)).

1. **Maya Chen (manager)** sees only the Payments team: budget 30,000, with 6,000 left.
   - Set **12,000** for Ben Walsh → _"The team budget would be exceeded"_. The prototype accepted this (finding C1).
   - Set **6,000** → saved. The budget now shows $0 left.
2. **Priya Shah (People team)** sees every team and approves pending bonuses, but cannot edit them. Approve Ben, open his **History**, then **Export payroll CSV**. The CSV holds approved bonuses only.
3. The seeded justification `Led the <b>card payments</b> migration` shows the markup as text. It is the stored-XSS fixture.

Configuration is validated at startup and documented in [`.env.example`](.env.example). Every credential in `docker-compose.yml` is a local, throwaway value.

## Test it

```bash
npm ci
npm run check              # typecheck (UI included, via JSDoc), lint, format, 253 unit tests; no Docker
npm run test:integration   # 181 tests on real MySQL 8.4 and PostgreSQL 16 (Testcontainers); needs Docker
npm run ci:local           # every CI job: the two above, a smoke test of `docker compose up`, npm audit,
                           # gitleaks, Trivy (repository and image), actionlint; ~1 min with cached images
```

**Tests against MySQL.** [`test/integration/global-setup.ts`](test/integration/global-setup.ts) starts MySQL 8.4 (the image Compose pins) and PostgreSQL 16, then applies the real migrations. `describeOnBothDialects` and `describeApiOnBothDialects` run every database and HTTP API suite once per database. `R5 / AC-017.2` fails if the run is not on a real MySQL 8.4 server. The suite runs with `TZ=Europe/Berlin`, to catch time-zone bugs.

**Business rules.** Every rule in the prototype's README, and every question it left open, maps to named tests in [`docs/domain/business-rules.md`](docs/domain/business-rules.md). For example, `AC-008.2 / C1` reproduces the prototype's budget bug. `AC-008.3 / C2` fires 20 rounds of concurrent saves; a mutation check showed that it fails once the row lock is removed.

**CI.** [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs the same jobs on every pull request. Actions are pinned to commit SHAs and scanner images to digests, and the workflow token is read-only.

## Issues found, and what happened to them

The full review, with severity, file:line and status, is in [`docs/security/findings.md`](docs/security/findings.md). The highest-impact items, in the order they were fixed:

| #       | Prototype problem                                                                          | Fix                                                                                | Proven by                                                            |
| ------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| S1      | Identity came from `X-Role` / `X-User-Email` headers: anyone could act as the People team  | Server-side users and roles; signed, revocable session cookie                      | `AC-006.1` (spoofed headers get 401 on every protected endpoint)     |
| S3      | Salary endpoints had no auth; managers could edit any team                                 | Every route authenticated; scope checked in services (out of scope → 404)          | `AC-008.4`, `AC-010.1`, `AC-007.4`                                   |
| S2      | Unauthenticated SQL injection (search, approve)                                            | Parameterised Kysely queries only, lint-enforced                                   | `AC-007.2`, `AC-009.3`, `AC-010.5`                                   |
| C1 / C2 | Budget check concatenated strings (`"24000.00" + 12000`); no locking                       | Integer-cents rules; budget row lock `FOR UPDATE`, READ COMMITTED                  | `AC-008.2`, `AC-008.3`                                               |
| C3      | Negative, `NaN` and 3-decimal amounts accepted                                             | Exact money parsing                                                                | `AC-008.1`                                                           |
| S5 / C5 | Approval was a `GET` with a shared key `letmein`; it approved anything                     | `POST`, People only, approves only the version seen, rules re-checked              | `AC-009.1..4`                                                        |
| S4      | Stored XSS through `innerHTML`                                                             | Rebuilt UI: `textContent` only, strict CSP, lint ban                               | `AC-015.1`, `AC-015.2`                                               |
| S7 / S6 | The project folder, source included, served as static files; secrets hardcoded             | Only `public/` is served; validated config with no secret defaults                 | `AC-003.1`, `AC-002.1`                                               |
| S9      | Salaries written to logs                                                                   | Key-based redaction, plus an error serializer that drops driver SQL and row values | `AC-003.3`, `S9: logging a real failing write…`                      |
| S11     | One bad request crashed the server                                                         | Express 5, a central error handler, one error contract                             | `AC-003.2`                                                           |
| S12     | Payroll CSV: pending bonuses included, no quoting, formula injection                       | Approved only, RFC 4180, formulas neutralised, every export audited                | `AC-011.1..4`                                                        |

**Why this order.**

1. **Who can do what (S1, S3), and unauthenticated database access (S2).** Anyone on the network could read every salary or approve bonuses.
2. **The rules that decide money (C1–C3, S5).** Wrong totals go straight to payroll.
3. **XSS (S4).** It needs a logged-in manager to plant it.
4. **Leaks and availability (S6–S12).**

### What remains, and why

| Remaining                                                                                                               | Why it is acceptable now                                                                                                                         | What production needs                                                                                               |
| ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Login is a **dev stub**: pick a user                                                                                    | SSO is not available in the assignment. Configuration refuses the stub when `NODE_ENV=production`, and Compose publishes the app on `127.0.0.1` only. | OIDC ([ADR-0003](docs/adr/0003-auth-stub-and-oidc.md)). With `AUTH_MODE=oidc` the app refuses to start today (fails closed). |
| Branch protection is not set up | One contributor so far | Require `check`, `integration` and `e2e-compose` to pass before merging |
| Rate limits are in memory, on the login and payroll export endpoints only                                               | Single instance                                                                                                                                  | A shared store (for example Redis) and limits at the gateway                                                         |
| MySQL connections do not use TLS | Compose runs on a local network | TLS with the RDS CA bundle, required in production ([E6](docs/operations/kubernetes-aws.md#before-go-live)) |
| CI scans the image but does not publish it | No registry yet | A publish job that pushes the scanned image by digest ([E6](docs/operations/kubernetes-aws.md#before-go-live)) |
| Budget and salary changes made directly in the database are not audited                                                 | The app has no endpoints for them                                                                                                                | Endpoints with history, or database-level auditing                                                                  |
| An employee or team that a bonus or budget refers to cannot be deleted (`ON DELETE RESTRICT`), and there is no "inactive" state | There is no offboarding feature. Refusing the delete keeps payroll and budgets consistent                                                  | An `active` flag on employees, set by the HR import                                                                 |
| An allocation keeps the team it was saved under if an employee moves mid-cycle                                          | There is no "move employee" feature                                                                                                              | Recompute or re-approve on a team change                                                                            |
| 8 moderate `npm audit` advisories in **dev-only** test tooling (testcontainers → archiver → glob/minimatch)              | Not in the runtime image: `npm audit --omit=dev` reports 0                                                                                       | Dependabot, and upstream fixes                                                                                      |
| Logout revokes **all** of a user's sessions                                                                             | Simple and safe                                                                                                                                  | Per-device sessions, if users need them                                                                             |
| A bonus can still be edited after it was exported to payroll; it re-opens and drops out of the next export | It needs a business decision, raised as [D7](docs/requirements.md#resolved-decisions) | Refuse edits after export, or close the cycle on export (People team decides) |
| The dev-login stub is guarded only by `NODE_ENV=production` (V2) | Local use only | An explicit `ALLOW_DEV_LOGIN` flag, so a shared staging stack cannot run the stub by accident |
| The session cookie has no `__Host-` prefix; `/readyz` shows the database type without login | Local use only; neither leaks salary data | `__Host-` prefix in production; health details only on an internal port |
| The payroll CSV includes each employee's base salary | Kept from the prototype's export | Confirm with payroll whether they need it; drop it if not (data minimisation) |
| The PostgreSQL code path stays, and only the integration suite runs it; production refuses it (V12)                                                  | It is the evidence that the port is clean: schema parity and every integration suite run on both databases. Compose and CI's smoke test use MySQL only. | Remove `migrations/postgres/`, the PostgreSQL branches in `src/db/` and the second test container            |
| No `/metrics` endpoint                                                                                                  | The planned metrics measured the dual-write migration and were withdrawn with it ([ADR-0007](docs/adr/0007-direct-mysql-cutover.md)). Logs and health checks cover the logging extension. | Request rate, errors and latency, with labels that never hold IDs or amounts |

## Decisions and assumptions

Each decision with lasting impact has an ADR in [`docs/adr/`](docs/adr/).

1. **MySQL directly, no dual-write** ([ADR-0007](docs/adr/0007-direct-mysql-cutover.md)). A staged dual-write migration was designed first ([ADR-0002](docs/adr/0002-staged-pg-to-mysql-migration.md)), then cut: the brief says there is no production data, and replication would add failure modes without value. The code stays dialect-neutral, and the integration suite runs on MySQL and PostgreSQL in one run. Schema parity, collation (`utf8mb4_0900_as_ci`), READ COMMITTED and exact decimals are tested on both. The [port map](docs/migration/port-map.md) lists each difference; ADR-0007 describes how a migration with real data would run.
2. **Server-side identity; OIDC in production** ([ADR-0003](docs/adr/0003-auth-stub-and-oidc.md)). The session cookie carries only a user ID and a session version. The role is loaded on every request, and logout revokes. Production uses the OIDC Authorization Code flow with PKCE: roles come from IdP group claims, and who manages whom comes from the directory, not the token.
3. **Money as integer cents** ([ADR-0004](docs/adr/0004-money-as-integer-cents.md)). The 15% rule is `amount × 100 ≤ salary × 15`, with no floats. API input is validated on its exact decimal form, so `0.29` stays 29 cents and `1.005` is rejected.
4. **IDs and timestamps generated by the application** ([ADR-0005](docs/adr/0005-uuidv7-identifiers.md)): UUIDv7 and UTC milliseconds, identical on both databases. IDs from requests are lower-cased to their canonical form before any query, because MySQL compares them byte by byte and PostgreSQL ignores case (`AC-005.5`).
5. **Questions the prototype left open** ([`docs/requirements.md`](docs/requirements.md#resolved-decisions)): an identical re-save keeps an approval, and a real change re-opens it; the People team approves but never edits; approval re-checks the rules; payroll gets approved bonuses only; limits are inclusive; a reviewer approves only the version they saw.
6. **Modular monolith** ([ADR-0001](docs/adr/0001-modular-monolith.md)): `auth`, `organization`, `bonus`, `payroll` and `health`, each layered routes → controllers → services → repositories and ports → model. Lint rejects imports that bypass a module's `index.ts`, and a module may import only its own table types, so its queries are typed against its own tables (`table-ownership.test.ts`). A table type written by hand would still compile; review catches that. One exception: three foreign keys from bonuses and budgets to employees and teams, because those rows change only outside the app ([amendment](docs/adr/0001-modular-monolith.md#amendment-2026-12-11-foreign-keys-from-bonus-into-organization)). The map and source tree are in [`docs/architecture.md`](docs/architecture.md). Services and controllers are factory functions that return named interfaces, wired by hand in `src/bootstrap.ts`. [ADR-0008](docs/adr/0008-factories-with-named-interfaces.md) explains why there are no classes and no DI container.
7. **Assumptions from the brief:** there is no production data, and the frontend may stay. The frontend was rebuilt anyway, because fixing the stored XSS under a strict CSP meant removing every `innerHTML` and inline handler.

## How AI was used, and how its output was checked

Most of the code and documentation was produced with Claude Code, working from written specs ([`docs/specs/`](docs/specs/)) and the rules in [`AGENTS.md`](AGENTS.md) and [`.claude/`](.claude/). Nothing was accepted on trust. Tests were written first and seen failing. Database behaviour was proven on real MySQL and PostgreSQL, a mutation check confirmed the concurrency test, and the UI was checked in a real browser. Independent AI reviewers got the code and the brief, not the author's conclusions. The [AI usage log](docs/ai/ai-usage.md) records each step: what AI produced, how it was verified, and what was corrected.

Examples of what this verification caught:

- **Salaries in logs, through driver errors.** mysql2 attaches the failing SQL with its values, and pg attaches the failing row. Key-based redaction could not catch either. Fixed with an error serializer, and tested with real failing writes on both databases.
- **MySQL behaves differently from PostgreSQL by default.** Under REPEATABLE READ, a read after a lock returned stale data, and "lock, then insert" deadlocked. Tests reproduced both, and READ COMMITTED fixed them.
- **An ID that worked on one database only.** An upper-case UUID found its record on PostgreSQL and returned 404 on MySQL. The test failed on MySQL first, then request IDs were canonicalised.
- **A test that passed by accident.** A migration meant to fail used an inline `REFERENCES`, which MySQL silently ignores.
- **A half-built migration mode that lost writes.** Writes went to one database and reads came from the other. This led to the decision to cut dual-write.

## My role as lead, and what I delegated to AI

AI agents wrote most of the code and documents in this repository. I directed the work, set the standards it had to meet, and decided what was accepted.

### Leading the work

- **Analysed the brief before any code.** I turned the assignment and the prototype's README into explicit requirements, business rules and open questions ([`docs/requirements.md`](docs/requirements.md)).
- **Planned the work and its scope.** I split it into milestones and atomic specs, and decided what is in this submission and what goes to the follow-up plan: OIDC, MySQL TLS, shared rate limits, an image publish job.
- **Delegated like a lead, not like a prompt.** Each agent got a narrow brief: the goal, the constraints, what was already ruled out, and how to report. Agents that would touch the same files ran one after another; independent work ran in parallel.
- **Controlled each phase and corrected the results.** Every milestone ended with a check against its spec and tests, and I sent back what did not hold up.
- **Used independent reviews as a control, not a formality.** Reviewers ran in separate agents and got the code and the brief, never my conclusions. Each finding was verified before it was acted on. Reviews and targeted audits caught:
  - salary data leaking into logs through driver errors;
  - a MySQL deadlock under the default isolation level;
  - the same ID behaving differently on the two databases;
  - a proxy setting that would have let clients bypass the login rate limit.

### Decisions

- **Set the order of fixes by risk.** Identity and authorization first, then the rules that decide money, then XSS, then leaks and availability.
- **Made the business decisions the prototype left open, and marked them for sign-off.** Six questions had no answer in the People team's rules. I decided each one, recorded the reasoning ([D1–D6](docs/requirements.md#resolved-decisions)), and would confirm them with the People team before go-live:
  - whether editing an approved bonus re-opens it;
  - whether the People team may edit;
  - whether approval re-checks the limits;
  - what payroll receives;
  - whether limits are inclusive;
  - whether a reviewer may approve a value they did not see.

  A seventh question, whether a bonus may change after it was exported to payroll, is open and listed for the People team (D7).
- **Over-scoped the migration, then cut it.** I first asked for a release-safe migration: write to both databases, read by a flag. The first review flagged that it was scheduled ahead of the required deliverables; I kept it and only reordered the work. The next assessment showed there was no data to migrate, so the machinery only added failure modes. I cut it and had its leftovers removed ([ADR-0007](docs/adr/0007-direct-mysql-cutover.md)). The lesson is in the playbook: check whether there is data to migrate before designing a migration ([E7 §7](docs/playbook/prototype-hardening.md#7-what-not-to-repeat-for-every-prototype)).
- **Kept scope small where the brief allowed it.** The UI stays basic, because a redesign was not required. MySQL TLS is a documented gap rather than a rushed change. Nothing went public before CI passed locally.

### Standards and handover

- **Set up the foundation for agent-driven development:**
  - the repository skeleton;
  - the conventions agents work under: `AGENTS.md`, `CLAUDE.md`, path-scoped rules, review agents, skills;
  - the guardrails that enforce them: lint rules for module boundaries, SQL safety and HTML sinks, file-guard and formatting hooks, tooling tests;
  - the code style: comments only where a variable or a decision is not obvious (the larger reasons live in specs, ADRs and commit messages), and braces always, enforced by lint.
- **Made the work reviewable and transferable.** The prototype is the first commit, so every change reads as a diff against it. Each change has one spec and small conventional commits, with a pull request template and CODEOWNERS. `npm run ci:local` lets anyone run the full pipeline before pushing.
- **Kept an honest go-live risk list, including where the process failed.** What is not done is listed with the reason it is acceptable now and what production needs. The [AI usage log](docs/ai/ai-usage.md) also records where the process slipped, and how each slip was caught: tests not seen failing first, a draft that claimed more than the code did.

## Extensions

|     | Extension                                              | Status                                                                                                                                                               |
| --- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | Audit trail: who changed a bonus, from what, and when  | **Done.** `allocation_history` written in the same transaction; history panel in the UI; every payroll export logged                                                 |
| E2  | SSO (OIDC)                                             | **Designed** in [ADR-0003](docs/adr/0003-auth-stub-and-oidc.md); the stub fails closed in production                                                                 |
| E3  | CI with tests against MySQL and scanning               | **Done**: lint, types, unit tests and coverage, integration on both databases, Compose smoke test on MySQL, `npm audit`, gitleaks, Trivy, Dependabot. Green on GitHub and in `npm run ci:local` |
| E4  | Structured logging, health/metrics                     | **Done.** pino JSON logs with redaction, `/healthz`, `/readyz`. No `/metrics` endpoint (see _What remains_)                                                          |
| E5  | Last year's bonus next to this year's                  | **Done** (API and UI column)                                                                                                                                         |
| E6 | Deploying on Kubernetes and AWS | **Written:** [EKS, RDS MySQL, Secrets Manager, migrations as a Job, probes, alerts](docs/operations/kubernetes-aws.md) |
| E7 | Making this repeatable for the next ten prototypes | **Written:** [intake tiers, a checklist from this review's findings, safe defaults for builders, a two-prototype pilot](docs/playbook/prototype-hardening.md) |
